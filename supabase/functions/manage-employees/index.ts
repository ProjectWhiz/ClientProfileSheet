import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type ManageRequest = {
  action?: string
  id?: string
  email?: string
  displayName?: string
  password?: string
  canManageUsers?: boolean
}

class RequestError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405)

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const authorization = req.headers.get('Authorization')
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new RequestError('Employee account management is not configured.', 500)
    }
    if (!token) throw new RequestError('Sign in to manage employee accounts.', 401)

    const supabase = createClient(supabaseUrl, anonKey)
    const { data: authData, error: authError } = await supabase.auth.getUser(token)
    if (authError || !authData.user) throw new RequestError('Your session is invalid or expired.', 401)

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: actor, error: actorError } = await admin
      .from('employee_profiles')
      .select('is_owner, can_manage_users')
      .eq('id', authData.user.id)
      .maybeSingle()

    if (actorError) throw actorError
    if (!actor || (!actor.is_owner && !actor.can_manage_users)) {
      throw new RequestError('You are not authorized to manage employee accounts.', 403)
    }

    const requestBody: unknown = await req.json()
    if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
      throw new RequestError('The request body must be an object.')
    }
    const body = requestBody as ManageRequest

    if (body.action === 'list') {
      const { data, error } = await admin
        .from('employee_profiles')
        .select('id, email, display_name, is_owner, can_manage_users, created_at')
        .order('created_at', { ascending: true })
      if (error) throw error
      return respond({ employees: data })
    }

    if (body.action === 'create') {
      const email = body.email?.trim().toLowerCase()
      const displayName = body.displayName?.trim()
      if (body.canManageUsers !== undefined && typeof body.canManageUsers !== 'boolean') {
        throw new RequestError('Account-management permission must be true or false.')
      }
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new RequestError('Enter a valid employee email address.')
      }
      if (!displayName) throw new RequestError('Enter the employee name.')
      if (!body.password || body.password.length < 12) {
        throw new RequestError('The temporary password must be at least 12 characters.')
      }
      if (body.canManageUsers && !actor.is_owner) {
        throw new RequestError('Only the owner can grant account-management access.', 403)
      }

      const { data, error } = await admin.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      })
      if (error) throw new RequestError(error.message, 400)

      const { error: profileError } = await admin.from('employee_profiles').insert({
        id: data.user.id,
        email,
        display_name: displayName,
        can_manage_users: Boolean(actor.is_owner && body.canManageUsers),
      })
      if (profileError) {
        const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id)
        if (cleanupError) {
          console.error('Could not remove incomplete employee auth user:', cleanupError)
        }
        throw new RequestError(profileError.message, 400)
      }

      return respond({ message: 'Employee account created.' })
    }

    if (body.action === 'update') {
      const id = body.id
      const email = body.email?.trim().toLowerCase()
      const displayName = body.displayName?.trim()
      if (body.canManageUsers !== undefined && typeof body.canManageUsers !== 'boolean') {
        throw new RequestError('Account-management permission must be true or false.')
      }
      if (!id || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new RequestError('Choose an employee and enter a valid email address.')
      }
      if (!displayName) throw new RequestError('Enter the employee name.')

      const { data: target, error: targetError } = await admin
        .from('employee_profiles')
        .select('id, is_owner')
        .eq('id', id)
        .maybeSingle()
      if (targetError) throw targetError
      if (!target) throw new RequestError('Employee account not found.', 404)
      if (target.is_owner && !actor.is_owner) {
        throw new RequestError('Only the owner can update the owner account.', 403)
      }
      if (body.canManageUsers !== undefined && !actor.is_owner) {
        throw new RequestError('Only the owner can change account-management access.', 403)
      }
      if (target.is_owner && body.canManageUsers === false) {
        throw new RequestError('The owner account must retain account-management access.', 400)
      }

      const { error: authUpdateError } = await admin.auth.admin.updateUserById(id, {
        email,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      })
      if (authUpdateError) throw new RequestError(authUpdateError.message, 400)

      const updates: { email: string; display_name: string; can_manage_users?: boolean } = {
        email,
        display_name: displayName,
      }
      if (actor.is_owner && body.canManageUsers !== undefined) {
        updates.can_manage_users = body.canManageUsers
      }

      const { error: profileUpdateError } = await admin
        .from('employee_profiles')
        .update(updates)
        .eq('id', id)
      if (profileUpdateError) throw profileUpdateError
      return respond({ message: 'Employee account updated.' })
    }

    if (body.action === 'delete') {
      const id = body.id
      if (!id) throw new RequestError('Choose an employee account to remove.')
      if (id === authData.user.id) throw new RequestError('You cannot delete your own account.')

      const { data: target, error: targetError } = await admin
        .from('employee_profiles')
        .select('id, is_owner')
        .eq('id', id)
        .maybeSingle()
      if (targetError) throw targetError
      if (!target) throw new RequestError('Employee account not found.', 404)
      if (target.is_owner) throw new RequestError('The owner account cannot be deleted.', 403)

      const { error } = await admin.auth.admin.deleteUser(id)
      if (error) throw new RequestError(error.message, 400)
      return respond({ message: 'Employee account deleted.' })
    }

    if (body.action === 'reset-password') {
      const id = body.id
      if (!id) throw new RequestError('Choose an employee account.')
      if (id === authData.user.id) {
        throw new RequestError('Use the password-change form to update your own password.')
      }
      if (typeof body.password !== 'string' || body.password.length < 12) {
        throw new RequestError('The temporary password must be at least 12 characters.')
      }

      const { data: target, error: targetError } = await admin
        .from('employee_profiles')
        .select('id, is_owner')
        .eq('id', id)
        .maybeSingle()
      if (targetError) throw targetError
      if (!target) throw new RequestError('Employee account not found.', 404)
      if (target.is_owner && !actor.is_owner) {
        throw new RequestError('Only an owner can reset an owner password.', 403)
      }

      const { error } = await admin.auth.admin.updateUserById(id, {
        password: body.password,
      })
      if (error) throw new RequestError(error.message, 400)
      return respond({
        message: 'Temporary password reset. Share it securely and have the employee change it after signing in.',
      })
    }

    throw new RequestError('Choose a supported employee account action.')
  } catch (error) {
    if (error instanceof RequestError) return respond({ error: error.message }, error.status)
    console.error('Employee account management failed:', error)
    return respond({ error: 'The employee account request could not be completed.' }, 500)
  }
})
