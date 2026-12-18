import { useEffect, useMemo, useState } from 'react'
import { evaluationConfig } from '../lib/evaluation'
import { supabase } from '../lib/supabaseClient'

const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)

const formatDate = (value) => {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString()
}

const getKnownValue = (submission) => {
  const evaluation = submission.payload?.evaluationSummary
  const combined = evaluation?.combinedOpportunity
  if (typeof combined === 'number' && Number.isFinite(combined)) return combined
  return (Number(evaluation?.tierProgramPrice) || 0) +
    (Number(evaluation?.requestedServiceValue) || 0)
}

const formatLabel = (key) =>
  key.replace(/([A-Z])/g, ' $1').replace(/^./, (character) => character.toUpperCase())

function EmployeePortal({ onBackToRoles }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [pageError, setPageError] = useState('')
  const [notice, setNotice] = useState('')
  const [submissions, setSubmissions] = useState([])
  const [employees, setEmployees] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [selectedTier, setSelectedTier] = useState('')
  const [valueOrder, setValueOrder] = useState('descending')
  const [loading, setLoading] = useState(true)
  const [accountBusy, setAccountBusy] = useState(false)
  const [newEmployee, setNewEmployee] = useState({
    email: '',
    displayName: '',
    password: '',
    canManageUsers: false,
  })
  const [employeeEdits, setEmployeeEdits] = useState({})
  const [employeePasswordResets, setEmployeePasswordResets] = useState({})
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useEffect(() => {
    let active = true
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setProfile(null)
        setSubmissions([])
        setEmployees([])
        setEmployeePasswordResets({})
        setPageError('')
        setSession(nextSession)
      }
    })

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setLoginError(error.message)
      setSession(data.session)
      setLoading(false)
    })

    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user) {
      return
    }

    let active = true
    supabase
      .from('employee_profiles')
      .select('id, email, display_name, is_owner, can_manage_users')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setPageError(`Could not load your employee profile: ${error.message}`)
        } else if (!data) {
          setPageError('This account is not authorized as an employee.')
        } else {
          setProfile(data)
        }
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [session])

  useEffect(() => {
    if (!profile) return

    let active = true
    const loadSubmissions = async () => {
      const allSubmissions = []
      const batchSize = 500
      for (let offset = 0; ; offset += batchSize) {
        const { data, error } = await supabase
          .from('client_profile_submissions')
          .select('id, created_at, submitted_at, company_name, contact_name, client_email, payload')
          .order('submitted_at', { ascending: false })
          .range(offset, offset + batchSize - 1)
        if (error) throw error
        allSubmissions.push(...data)
        if (data.length < batchSize) break
      }
      return allSubmissions
    }

    loadSubmissions()
      .then((data) => {
        if (active) setSubmissions(data)
      })
      .catch((error) => {
        if (active) setPageError(`Could not load client profiles: ${error.message}`)
      })

    return () => {
      active = false
    }
  }, [profile])

  useEffect(() => {
    if (!profile?.is_owner && !profile?.can_manage_users) return

    let active = true
    supabase.functions
      .invoke('manage-employees', { body: { action: 'list' } })
      .then(({ data, error }) => {
        if (!active) return
        if (error) throw new Error(data?.error || error.message)
        if (data?.error) throw new Error(data.error)
        setEmployees(data.employees || [])
      })
      .catch((error) => {
        if (active) setPageError(`Could not load employee accounts: ${error.message}`)
      })

    return () => {
      active = false
    }
  }, [profile])

  const tiers = Object.keys(evaluationConfig.tiers)
  const filteredSubmissions = useMemo(() => {
    return submissions
      .filter((submission) => {
        const date = (submission.submitted_at || submission.created_at || '').slice(0, 10)
        const tier = submission.payload?.evaluationSummary?.preliminaryTier || ''
        return (!dateFrom || date >= dateFrom) &&
          (!dateTo || date <= dateTo) &&
          (!selectedTier || tier === selectedTier)
      })
      .sort((left, right) => {
        const difference = getKnownValue(left) - getKnownValue(right)
        return valueOrder === 'ascending' ? difference : -difference
      })
  }, [submissions, dateFrom, dateTo, selectedTier, valueOrder])

  const handleLogin = async (event) => {
    event.preventDefault()
    setLoginError('')
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) {
        setLoginError(error.message)
        return
      }
      setPassword('')
    } catch (error) {
      setLoginError(`Could not sign in: ${error.message}`)
    }
  }

  const handleLogout = async () => {
    setPageError('')
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setPageError(`Could not sign out: ${error.message}`)
        return
      }
      onBackToRoles()
    } catch (error) {
      setPageError(`Could not sign out: ${error.message}`)
    }
  }

  const changePassword = async (event) => {
    event.preventDefault()
    setNotice('')
    setPageError('')
    if (newPassword.length < 12) {
      setPageError('Your new password must be at least 12 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPageError('The new passwords do not match.')
      return
    }

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: currentPassword,
      })
      if (signInError) {
        setPageError(`Could not verify your current password: ${signInError.message}`)
        return
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) {
        setPageError(`Could not change your password: ${error.message}`)
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setNotice('Password changed successfully.')
    } catch (error) {
      setPageError(`Could not change your password: ${error.message}`)
    }
  }

  const manageEmployee = async (body, successMessage) => {
    setAccountBusy(true)
    setPageError('')
    setNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('manage-employees', { body })
      if (error || data?.error) {
        setPageError(data?.error || error.message)
        setAccountBusy(false)
        return false
      }
      setNotice(data?.message || successMessage)
      const { data: refreshed, error: refreshError } = await supabase.functions.invoke(
        'manage-employees',
        { body: { action: 'list' } },
      )
      if (refreshError || refreshed?.error) {
        setPageError(refreshed?.error || refreshError.message)
        setAccountBusy(false)
        return false
      }
      setEmployees(refreshed.employees || [])
      setAccountBusy(false)
      return true
    } catch (error) {
      setPageError(`Could not manage employee account: ${error.message}`)
      setAccountBusy(false)
      return false
    }
  }

  const createEmployee = async (event) => {
    event.preventDefault()
    const created = await manageEmployee(
      { action: 'create', ...newEmployee },
      'Employee account created.',
    )
    if (created) {
      setNewEmployee({ email: '', displayName: '', password: '', canManageUsers: false })
    }
  }

  const updateEmployee = async (event, employee) => {
    event.preventDefault()
    const edit = employeeEdits[employee.id] || employee
    const updated = await manageEmployee({
      action: 'update',
      id: employee.id,
      email: edit.email,
      displayName: edit.display_name,
      ...(profile.is_owner ? { canManageUsers: Boolean(edit.can_manage_users) } : {}),
    }, 'Employee account updated.')
    if (updated) {
      setEmployeeEdits((previous) => {
        const next = { ...previous }
        delete next[employee.id]
        return next
      })
    }
  }

  const deleteEmployee = async (employee) => {
    if (!window.confirm(`Delete the employee account for ${employee.email}?`)) return
    await manageEmployee({ action: 'delete', id: employee.id }, 'Employee account deleted.')
  }

  const resetEmployeePassword = async (employee) => {
    const newTemporaryPassword = employeePasswordResets[employee.id] || ''
    setPageError('')
    setNotice('')
    if (newTemporaryPassword.length < 12) {
      setPageError('The temporary password must be at least 12 characters.')
      return
    }

    const updated = await manageEmployee({
      action: 'reset-password',
      id: employee.id,
      password: newTemporaryPassword,
    }, `Password reset for ${employee.email}. Share the temporary password securely.`)
    if (updated) {
      setEmployeePasswordResets((previous) => {
        const next = { ...previous }
        delete next[employee.id]
        return next
      })
    }
  }

  if (loading || (session?.user && !profile && !pageError)) {
    return (
      <main className="page-shell">
        <section className="portal-card panel" aria-live="polite">Loading employee portal…</section>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="page-shell">
        <div className="bg-shape bg-shape-left" aria-hidden="true"></div>
        <div className="bg-shape bg-shape-right" aria-hidden="true"></div>
        <section className="portal-card panel">
          <p className="brand-name">1st Step Branding</p>
          <h1>Employee login</h1>
          <p className="section-description">Sign in to view completed client assessments and profile sheets.</p>
          {loginError ? <p className="submit-message error" role="alert">{loginError}</p> : null}
          <form onSubmit={handleLogin}>
            <label>
              Work email
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <div className="button-row">
              <button type="button" className="secondary" onClick={onBackToRoles}>Back</button>
              <button type="submit" className="primary">Sign in</button>
            </div>
          </form>
        </section>
      </main>
    )
  }

  return (
    <main className="page-shell">
      <div className="bg-shape bg-shape-left" aria-hidden="true"></div>
      <div className="bg-shape bg-shape-right" aria-hidden="true"></div>
      <div className="employee-dashboard">
        <header className="form-header dashboard-header">
          <div>
            <p className="brand-name">1st Step Branding</p>
            <p className="step-indicator">Signed in as {profile?.display_name || session.user.email}</p>
          </div>
          <div className="button-row">
            <button type="button" className="secondary" onClick={handleLogout}>Sign out</button>
          </div>
          <h1>Client dashboard</h1>
        </header>

        {pageError ? <p className="submit-message error" role="alert">{pageError}</p> : null}
        {notice ? <p className="submit-message success" role="status">{notice}</p> : null}

        {profile ? (
          <>
            <section className="panel dashboard-filters">
              <div className="section-heading-row">
                <h2>Completed assessments</h2>
                <p>{filteredSubmissions.length} of {submissions.length} records</p>
              </div>
              <div className="grid four">
                <label>
                  From date
                  <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
                </label>
                <label>
                  To date
                  <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
                </label>
                <label>
                  Tier
                  <select value={selectedTier} onChange={(event) => setSelectedTier(event.target.value)}>
                    <option value="">All tiers</option>
                    {tiers.map((tier) => <option key={tier} value={tier}>{tier}</option>)}
                  </select>
                </label>
                <label>
                  Known value
                  <select value={valueOrder} onChange={(event) => setValueOrder(event.target.value)}>
                    <option value="descending">Highest to lowest</option>
                    <option value="ascending">Lowest to highest</option>
                  </select>
                </label>
              </div>
              <p className="field-hint">
                Known value includes the recommended tier program and requested add-ons; it is not a business valuation or estimated upsell.
              </p>
            </section>

            {filteredSubmissions.length ? (
              <section className="panel submission-list" aria-label="Completed client profiles">
                {filteredSubmissions.map((submission) => {
                  const evaluation = submission.payload?.evaluationSummary || {}
                  const isExpanded = String(selectedId) === String(submission.id)
                  const detailsId = `submission-details-${submission.id}`
                  return (
                    <div className="submission-item" key={submission.id}>
                      <button
                        type="button"
                        className={`submission-row${isExpanded ? ' selected' : ''}`}
                        aria-expanded={isExpanded}
                        aria-controls={isExpanded ? detailsId : undefined}
                        onClick={() => setSelectedId(isExpanded ? null : submission.id)}
                      >
                        <span>
                          <strong>{submission.company_name || 'Unnamed client'}</strong>
                          <small>{submission.contact_name || 'No contact'} · {formatDate(submission.submitted_at || submission.created_at)}</small>
                        </span>
                        <span className="submission-tier">{evaluation.preliminaryTier || 'Tier unavailable'}</span>
                        <strong>{formatCurrency(getKnownValue(submission))}</strong>
                        <span className="submission-toggle" aria-hidden="true">
                          {isExpanded ? 'Hide details −' : 'View details +'}
                        </span>
                      </button>
                      {isExpanded ? (
                        <SubmissionDetails id={detailsId} submission={submission} />
                      ) : null}
                    </div>
                  )
                })}
              </section>
            ) : (
              <section className="panel"><p>No completed assessments match these filters.</p></section>
            )}

            <section className="panel password-panel">
              <h2>Change your password</h2>
              <form className="grid three" onSubmit={changePassword}>
                <label>
                  Current password
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
                <div className="button-row">
                  <button type="submit" className="primary">Update password</button>
                </div>
              </form>
            </section>

            {profile.is_owner || profile.can_manage_users ? (
              <section className="panel account-management">
                <h2>Employee account management</h2>
                <p className="section-description">
                  Create, update, or remove employee accounts and reset employee passwords. Only owners can grant account-manager access.
                </p>
                <form className="employee-create-form" onSubmit={createEmployee}>
                  <label>
                    Employee name
                    <input
                      required
                      value={newEmployee.displayName}
                      onChange={(event) => setNewEmployee((previous) => ({ ...previous, displayName: event.target.value }))}
                    />
                  </label>
                  <label>
                    Work email
                    <input
                      type="email"
                      required
                      value={newEmployee.email}
                      onChange={(event) => setNewEmployee((previous) => ({ ...previous, email: event.target.value }))}
                    />
                  </label>
                  <label>
                    Temporary password (12+ characters)
                    <input
                      type="password"
                      minLength={12}
                      required
                      value={newEmployee.password}
                      onChange={(event) => setNewEmployee((previous) => ({ ...previous, password: event.target.value }))}
                    />
                  </label>
                  {profile.is_owner ? (
                    <label className="checkbox-item permission-option">
                      <input
                        type="checkbox"
                        checked={newEmployee.canManageUsers}
                        onChange={(event) => setNewEmployee((previous) => ({
                          ...previous,
                          canManageUsers: event.target.checked,
                        }))}
                      />
                      <span>Make this employee an account manager</span>
                    </label>
                  ) : null}
                  <div className="button-row">
                    <button type="submit" className="primary" disabled={accountBusy}>Create employee login</button>
                  </div>
                </form>

                <h3>Employee accounts</h3>
                <div className="employee-list">
                  {employees.map((employee) => {
                    const edit = employeeEdits[employee.id] || employee
                    return (
                      <form
                        className="employee-edit-row"
                        key={employee.id}
                        onSubmit={(event) => updateEmployee(event, employee)}
                      >
                        <label>
                          Name
                          <input
                            required
                            value={edit.display_name}
                            onChange={(event) => setEmployeeEdits((previous) => ({
                              ...previous,
                              [employee.id]: { ...edit, display_name: event.target.value },
                            }))}
                            disabled={employee.is_owner && !profile.is_owner}
                          />
                        </label>
                        <label>
                          Email
                          <input
                            type="email"
                            required
                            value={edit.email}
                            onChange={(event) => setEmployeeEdits((previous) => ({
                              ...previous,
                              [employee.id]: { ...edit, email: event.target.value },
                            }))}
                            disabled={employee.is_owner && !profile.is_owner}
                          />
                        </label>
                        {employee.is_owner ? (
                          <p>Owner</p>
                        ) : profile.is_owner ? (
                          <label className="checkbox-item permission-option">
                            <input
                              type="checkbox"
                              checked={Boolean(edit.can_manage_users || employee.is_owner)}
                              disabled={employee.is_owner}
                              onChange={(event) => setEmployeeEdits((previous) => ({
                                ...previous,
                                [employee.id]: { ...edit, can_manage_users: event.target.checked },
                              }))}
                            />
                            <span>Can manage accounts</span>
                          </label>
                        ) : (
                          <p>{employee.can_manage_users ? 'Account manager' : 'Employee'}</p>
                        )}
                        {!employee.is_owner ? (
                          <label>
                            Temporary password (12+ characters)
                            <input
                              type="password"
                              autoComplete="new-password"
                              value={employeePasswordResets[employee.id] || ''}
                              onChange={(event) => setEmployeePasswordResets((previous) => ({
                                ...previous,
                                [employee.id]: event.target.value,
                              }))}
                              disabled={accountBusy || employee.id === session.user.id}
                            />
                          </label>
                        ) : null}
                        <div className="button-row">
                          <button
                            type="submit"
                            className="secondary"
                            disabled={accountBusy || (employee.is_owner && !profile.is_owner)}
                          >
                            Save
                          </button>
                          {!employee.is_owner ? (
                            <>
                              <button
                                type="button"
                                className="secondary"
                                disabled={accountBusy || employee.id === session.user.id}
                                onClick={() => resetEmployeePassword(employee)}
                              >
                                Reset password
                              </button>
                              <button
                                type="button"
                                className="danger-button"
                                disabled={accountBusy || employee.id === session.user.id}
                                onClick={() => deleteEmployee(employee)}
                              >
                                Delete
                              </button>
                            </>
                          ) : null}
                        </div>
                      </form>
                    )
                  })}
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  )
}

function SubmissionDetails({ id, submission }) {
  const payload = submission.payload || {}
  const profileFields = Object.entries(payload).filter(([key, value]) =>
    !['assessmentAnswers', 'verifiedAssessment', 'evaluationSummary', 'selectedServices', 'selectedAddonIds', 'recommendedAddonIds', 'submittedAt'].includes(key) &&
    (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') &&
    value !== '',
  )
  const evaluation = payload.evaluationSummary || {}

  return (
    <section className="panel submission-details" id={id}>
      <h2>{submission.company_name || 'Client profile'}</h2>
      <p className="section-description">Submitted {formatDate(submission.submitted_at || submission.created_at)}</p>
      <h3>Client profile sheet</h3>
      <dl className="profile-details">
        {profileFields.map(([key, value]) => (
          <div key={key}>
            <dt>{formatLabel(key)}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      <h3>Assessment</h3>
      <p>
        Self-reported score: <strong>{evaluation.selfReportedScore ?? 'Unavailable'}/20</strong>
        {' · '}Preliminary tier: <strong>{evaluation.preliminaryTier || 'Unavailable'}</strong>
        {' · '}Customer score: <strong>{evaluation.customerScore?.total ?? 'Unavailable'}/10</strong>
      </p>
      {Array.isArray(payload.assessmentAnswers) ? (
        <ol className="assessment-detail-list">
          {payload.assessmentAnswers.map((answer, index) => (
            <li key={answer.questionId || index}>
              <span>{answer.question || `Question ${index + 1}`}</span>
              <strong>{answer.score ?? 'Not scored'}</strong>
            </li>
          ))}
        </ol>
      ) : <p>Assessment answers are not available for this submission.</p>}
      {Array.isArray(payload.verifiedAssessment) ? (
        <>
          <h3>Consultant review</h3>
          <ul className="assessment-detail-list">
            {payload.verifiedAssessment.map((answer, index) => (
              <li key={answer.questionId || index}>
                <span>{answer.question || `Question ${index + 1}`} · {answer.status || 'Unverified'}</span>
                <strong>{answer.verifiedScore ?? 'Not scored'}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {payload.consultantNotes ? (
        <p><strong>Consultant notes:</strong> {payload.consultantNotes}</p>
      ) : null}
    </section>
  )
}

export default EmployeePortal
