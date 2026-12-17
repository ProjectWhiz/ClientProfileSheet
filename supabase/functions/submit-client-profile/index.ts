import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as XLSX from 'https://esm.sh/xlsx@0.18.5'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type ProfilePayload = {
  dateCreated?: string
  salesRep?: string
  marketingRep?: string
  graphicsItRep?: string
  companyName?: string
  industry?: string
  organizationType?: string
  businessDescription?: string
  contactName?: string
  marketingContact?: string
  marketingPhone?: string
  purchasingContact?: string
  purchasingPhone?: string
  address?: string
  city?: string
  state?: string
  zip?: string
  officePhone?: string
  fax?: string
  mobile?: string
  website?: string
  email?: string
  consultationDate?: string
  basicNeedsGoals?: string
  neededByFirst?: string
  noteFirst?: string
  primaryNeed?: string
  neededBySecond?: string
  noteSecond?: string
  selectedServices?: string[]
  selectedAddonIds?: string[]
  assessmentAnswers?: Array<{ question: string; score: number }>
  verifiedAssessment?: Array<{
    question: string
    selfReportedScore: number
    verifiedScore: number | null
    status: string
  }>
  consultantNotes?: string
  evaluationSummary?: {
    selfReportedScore?: number
    preliminaryTier?: string
    tierProgram?: string
    tierProgramPrice?: number
    tierDurationDays?: number
    verifiedScore?: number | null
    scoreDifference?: number | null
    customerScore?: {
      total?: number
      uncappedTotal?: number
      interpretation?: string
      categories?: Record<string, number>
      naicsIndustry?: { code: string; title: string } | null
    }
    requestedBusinessAddons?: Array<{ name: string; price: number }>
    requestedMarketingAddons?: Array<{ name: string; price: number }>
    requestedServiceValue?: number
    recommendedAddons?: Array<{ name: string; price: number }>
    maximumSuggestedUpsellValue?: number
    estimatedUpsellValue?: number | null
    totalEstimatedOpportunity?: number | null
    combinedOpportunity?: number | null
  }
  submittedAt?: string
}

const toSafe = (value: unknown) => (value === null || value === undefined ? '' : String(value))
const escapeHtml = (value: unknown) =>
  toSafe(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
const formatCurrency = (value: number | undefined) =>
  typeof value === 'number' ? `$${value.toLocaleString('en-US')}` : 'Not available'
const renderServiceList = (services: Array<{ name: string; price: number }> = []) =>
  services.length
    ? services
        .map((service) => `<li>${escapeHtml(service.name)} — ${formatCurrency(service.price)}</li>`)
        .join('')
    : '<li>None selected</li>'

const toSheetRows = (payload: ProfilePayload): Array<[string, string]> => {
  const services = (payload.selectedServices ?? []).length
    ? payload.selectedServices!.join(', ')
    : ''
  const evaluation = payload.evaluationSummary
  const scoreCategories = evaluation?.customerScore?.categories ?? {}
  const requestedBusiness = evaluation?.requestedBusinessAddons ?? []
  const requestedMarketing = evaluation?.requestedMarketingAddons ?? []
  const recommendations = evaluation?.recommendedAddons ?? []

  return [
    ['Submitted At', toSafe(payload.submittedAt)],
    ['Date Created', toSafe(payload.dateCreated)],
    ['Sales Rep', toSafe(payload.salesRep)],
    ['Marketing Rep', toSafe(payload.marketingRep)],
    ['Graphics/IT Rep', toSafe(payload.graphicsItRep)],
    ['Company Name', toSafe(payload.companyName)],
    ['Industry', toSafe(payload.industry)],
    ['Organization Type', toSafe(payload.organizationType)],
    ['Business Description', toSafe(payload.businessDescription)],
    ['Contact Name', toSafe(payload.contactName)],
    ['Marketing Contact', toSafe(payload.marketingContact)],
    ['Marketing Phone', toSafe(payload.marketingPhone)],
    ['Purchasing Contact', toSafe(payload.purchasingContact)],
    ['Purchasing Phone', toSafe(payload.purchasingPhone)],
    ['Address', toSafe(payload.address)],
    ['City', toSafe(payload.city)],
    ['State', toSafe(payload.state)],
    ['Zip', toSafe(payload.zip)],
    ['Office Phone', toSafe(payload.officePhone)],
    ['Fax', toSafe(payload.fax)],
    ['Mobile', toSafe(payload.mobile)],
    ['Website', toSafe(payload.website)],
    ['Email', toSafe(payload.email)],
    ['Consultation Date', toSafe(payload.consultationDate)],
    ['Basic Needs / Goals', toSafe(payload.basicNeedsGoals)],
    ['Needed By (First)', toSafe(payload.neededByFirst)],
    ['Note (First)', toSafe(payload.noteFirst)],
    ['Primary Need', toSafe(payload.primaryNeed)],
    ['Needed By (Second)', toSafe(payload.neededBySecond)],
    ['Note (Second)', toSafe(payload.noteSecond)],
    ['Selected Services', services],
    ['Self-Reported Assessment Score', toSafe(evaluation?.selfReportedScore)],
    ['Preliminary Tier', toSafe(evaluation?.preliminaryTier)],
    ['Recommended Program', toSafe(evaluation?.tierProgram)],
    ['Tier Program Starting Price', formatCurrency(evaluation?.tierProgramPrice)],
    ['Tier Duration (Days)', toSafe(evaluation?.tierDurationDays)],
    ['Verified Assessment Score', toSafe(evaluation?.verifiedScore)],
    ['Self-Reported Minus Verified Difference', toSafe(evaluation?.scoreDifference)],
    ['Customer Score', toSafe(evaluation?.customerScore?.total)],
    ['Customer Score Category Points Before Cap', toSafe(evaluation?.customerScore?.uncappedTotal)],
    ['Customer Score Interpretation', toSafe(evaluation?.customerScore?.interpretation)],
    ['2022 NAICS Match', evaluation?.customerScore?.naicsIndustry
      ? `${evaluation.customerScore.naicsIndustry.code} - ${evaluation.customerScore.naicsIndustry.title}`
      : 'No exact six-digit match'],
    ...Object.entries(scoreCategories).map(([category, score]) => [`Customer Score: ${category}`, toSafe(score)] as [string, string]),
    ['Requested Business Add-ons', requestedBusiness.map((service) => service.name).join(', ')],
    ['Requested Business Add-on Value', formatCurrency(requestedBusiness.reduce((total, service) => total + service.price, 0))],
    ['Requested Marketing Add-ons', requestedMarketing.map((service) => service.name).join(', ')],
    ['Requested Marketing Add-on Value', formatCurrency(requestedMarketing.reduce((total, service) => total + service.price, 0))],
    ['Requested Service Value', formatCurrency(evaluation?.requestedServiceValue)],
    ['Recommended Additional Services', recommendations.map((service) => service.name).join(', ')],
    ['Maximum Suggested Upsell Value', formatCurrency(evaluation?.maximumSuggestedUpsellValue)],
    ['Estimated Upsell Value', formatCurrency(evaluation?.estimatedUpsellValue ?? undefined)],
    ['Total Estimated Opportunity', formatCurrency(evaluation?.totalEstimatedOpportunity ?? undefined)],
    ['Combined Opportunity', formatCurrency(evaluation?.combinedOpportunity ?? undefined)],
    ['Consultant Notes', toSafe(payload.consultantNotes)],
    ...((payload.verifiedAssessment ?? []).map((answer, index) => [
      `Verification ${index + 1}: ${answer.question}`,
      `Status: ${answer.status}; self-reported: ${answer.selfReportedScore}; verified: ${answer.verifiedScore ?? 'Not scored'}`,
    ] as [string, string])),
  ]
}

const buildExcelAttachment = (payload: ProfilePayload) => {
  const rows = [['Field', 'Value'], ...toSheetRows(payload)]
  const worksheet = XLSX.utils.aoa_to_sheet(rows)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Client Profile')

  const content = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'base64',
  })

  const companyPart = toSafe(payload.companyName).trim().replace(/[^a-zA-Z0-9-_]+/g, '-')
  const fallback = `submission-${new Date().toISOString().slice(0, 10)}`
  const safeName = (companyPart || fallback).slice(0, 60)

  return {
    filename: `client-profile-${safeName}.xlsx`,
    content,
  }
}

const buildHtml = (payload: ProfilePayload) => {
  const evaluation = payload.evaluationSummary
  const customerScoreCategories = evaluation?.customerScore?.categories ?? {}
  const requestedBusiness = evaluation?.requestedBusinessAddons ?? []
  const requestedMarketing = evaluation?.requestedMarketingAddons ?? []
  const recommendations = evaluation?.recommendedAddons ?? []
  const verificationRows = (payload.verifiedAssessment ?? [])
    .map(
      (answer) =>
        `<li>${escapeHtml(answer.question)} — ${escapeHtml(answer.status)}; self-reported: ${answer.selfReportedScore}; verified: ${answer.verifiedScore ?? 'Not scored'}</li>`,
    )
    .join('')

  return `
    <h2>Client Evaluation Report</h2>
    <p><strong>Submitted At:</strong> ${escapeHtml(payload.submittedAt)}</p>
    <h3>Client and Business</h3>
    <p><strong>Company:</strong> ${escapeHtml(payload.companyName)}</p>
    <p><strong>Contact Name:</strong> ${escapeHtml(payload.contactName)}</p>
    <p><strong>Client Email:</strong> ${escapeHtml(payload.email)}</p>
    <p><strong>Office Phone:</strong> ${escapeHtml(payload.officePhone)}</p>
    <p><strong>Mobile:</strong> ${escapeHtml(payload.mobile)}</p>
    <p><strong>Address:</strong> ${escapeHtml(payload.address)}, ${escapeHtml(payload.city)}, ${escapeHtml(payload.state)} ${escapeHtml(payload.zip)}</p>
    <p><strong>Industry:</strong> ${escapeHtml(payload.industry)}</p>
    <p><strong>Organization Type:</strong> ${escapeHtml(payload.organizationType)}</p>
    <p><strong>Business Description:</strong> ${escapeHtml(payload.businessDescription)}</p>
    <p><strong>Primary Need:</strong> ${escapeHtml(payload.primaryNeed)}</p>
    <p><strong>Goals and Context:</strong> ${escapeHtml(payload.basicNeedsGoals)}</p>
    <h3>Readiness Assessment</h3>
    <p><strong>Self-Reported Assessment:</strong> ${evaluation?.selfReportedScore ?? 'Not available'} / 20</p>
    <p><strong>Preliminary Tier:</strong> ${escapeHtml(evaluation?.preliminaryTier)} — ${escapeHtml(evaluation?.tierProgram)}</p>
    <p><strong>Tier Program Starting Price:</strong> ${formatCurrency(evaluation?.tierProgramPrice)} (${escapeHtml(evaluation?.tierDurationDays)} days)</p>
    <h3>Customer Score</h3>
    <p><strong>Customer Score:</strong> ${evaluation?.customerScore?.total ?? 'Not available'} / 10 — ${escapeHtml(evaluation?.customerScore?.interpretation)}</p>
    <p><strong>Category points before 10-point cap:</strong> ${evaluation?.customerScore?.uncappedTotal ?? 'Not available'}</p>
    <p><strong>2022 NAICS match:</strong> ${escapeHtml(evaluation?.customerScore?.naicsIndustry
      ? `${evaluation.customerScore.naicsIndustry.code} - ${evaluation.customerScore.naicsIndustry.title}`
      : 'No exact six-digit match')}</p>
    <ul>${Object.entries(customerScoreCategories).map(([name, score]) => `<li>${escapeHtml(name)}: ${score}</li>`).join('')}</ul>
    <h3>Requested Business Add-ons</h3>
    <ul>${renderServiceList(requestedBusiness)}</ul>
    <h3>Requested Marketing Add-ons</h3>
    <ul>${renderServiceList(requestedMarketing)}</ul>
    <p><strong>Requested Service Value:</strong> ${formatCurrency(evaluation?.requestedServiceValue)}</p>
    <h3>Recommended Additional Services</h3>
    <ul>${renderServiceList(recommendations)}</ul>
    <p><strong>Maximum Suggested Upsell Value:</strong> ${formatCurrency(evaluation?.maximumSuggestedUpsellValue)}</p>
    <p><strong>Estimated Upsell Value:</strong> Not calculated (acceptance probabilities require historical outcome data).</p>
    <p><strong>Total Estimated Opportunity:</strong> Not available until an estimated upsell value can be calculated.</p>
    <p><strong>Combined Opportunity:</strong> Not available until an estimated upsell value can be calculated.</p>
    <h3>Consultant Verification and Notes</h3>
    <p><strong>Verified Assessment Score:</strong> ${evaluation?.verifiedScore ?? 'Incomplete'} / 20</p>
    <p><strong>Self-Reported minus Verified:</strong> ${evaluation?.scoreDifference ?? 'Not available'}</p>
    <ul>${verificationRows || '<li>No verification recorded</li>'}</ul>
    <p><strong>Consultant Notes:</strong> ${escapeHtml(payload.consultantNotes)}</p>
  `
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const serviceEmail = Deno.env.get('SERVICE_EMAIL')
    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')

    if (!serviceEmail || !resendApiKey || !fromEmail) {
      return new Response(
        JSON.stringify({
          error: 'Missing SERVICE_EMAIL, RESEND_API_KEY, or RESEND_FROM_EMAIL secret.',
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    const payload = (await req.json()) as ProfilePayload

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY secret.' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

    const { error: insertError } = await supabaseAdmin.from('client_profile_submissions').insert({
      company_name: payload.companyName ?? null,
      client_email: payload.email,
      contact_name: payload.contactName ?? null,
      submitted_at: payload.submittedAt ?? new Date().toISOString(),
      payload,
      selected_services: payload.selectedServices ?? [],
    })

    if (insertError) {
      throw new Error(`Database insert failed: ${insertError.message}`)
    }

    const html = buildHtml(payload)
    const excelAttachment = buildExcelAttachment(payload)

    const sendEmail = async (to: string) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to,
          subject: `Client Profile Submission - ${payload.companyName || payload.contactName || 'New Client'}`,
          html,
          attachments: [excelAttachment],
        }),
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`Email send failed for ${to}: ${text}`)
      }
    }

    await sendEmail(serviceEmail)

    return new Response(
      JSON.stringify({
        message: 'Client profile submitted and sent to service@1ststepbranding.com.',
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Unknown server error',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
