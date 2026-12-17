import config from '../data/evaluation_config.json'
import naicsData from '../data/naics_2022.json'

const text = (profile, field) => String(profile[field] ?? '').trim()
const hasText = (profile, field) => Boolean(text(profile, field))
const normalizeIndustryTitle = (title) =>
  title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim()
const naicsCodesByTitle = new Map(
  Object.entries(naicsData.industries).map(([code, title]) => [normalizeIndustryTitle(title), code]),
)
const matchNaicsIndustry = (industry) => {
  const code = industry.match(/^\d{6}$/)?.[0] ??
    naicsCodesByTitle.get(normalizeIndustryTitle(industry))
  const title = code ? naicsData.industries[code] : null
  return title ? { code, title } : null
}
const goalsAreSubstantive = (profile) => text(profile, 'basicNeedsGoals').length >= 30
const locationIsComplete = (profile) =>
  ['city', 'state', 'zip'].every((field) => hasText(profile, field))
const phoneIsPresent = (profile) =>
  ['officePhone', 'mobile', 'marketingPhone', 'purchasingPhone'].some(
    (field) => text(profile, field).replace(/\D/g, '').length >= 7,
  )
const emailIsValid = (profile) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(profile, 'email'))

export function scoreCustomerProfile(profile, requestedAddonIds) {
  const descriptionLength = text(profile, 'businessDescription').length
  const hasRequestedAddons = requestedAddonIds.length > 0
  const hasContext = goalsAreSubstantive(profile)
  const naicsIndustry = matchNaicsIndustry(text(profile, 'industry'))
  const categories = {
    businessSpecificity:
      (descriptionLength >= 40 ? 0.75 : 0) + (descriptionLength >= 120 ? 0.75 : 0),
    businessIdentity:
      (hasText(profile, 'companyName') ? 0.4 : 0) +
      (hasText(profile, 'organizationType') ? 0.2 : 0) +
      (hasText(profile, 'website') ? 0.2 : 0) +
      (locationIsComplete(profile) ? 0.2 : 0) +
      (naicsIndustry ? 0.5 : 0),
    contactReadiness:
      (hasText(profile, 'contactName') ? 0.5 : 0) +
      (emailIsValid(profile) ? 0.5 : 0) +
      (phoneIsPresent(profile) ? 0.5 : 0),
    addonRequestClarity: (hasRequestedAddons ? 0.75 : 0) + (hasContext ? 0.75 : 0),
    contextConsistency:
      (descriptionLength >= 40 ? 0.75 : 0) +
      (hasContext ? 0.75 : 0) +
      (hasText(profile, 'industry') &&
      (hasText(profile, 'primaryNeed') || hasContext || hasRequestedAddons)
        ? 0.5
        : 0) +
      (hasText(profile, 'primaryNeed') && hasContext ? 0.5 : 0),
    profileCompleteness:
      0.25 *
      [
        hasText(profile, 'companyName'),
        hasText(profile, 'industry'),
        hasText(profile, 'contactName'),
        emailIsValid(profile),
        phoneIsPresent(profile),
        descriptionLength >= 40,
        hasContext,
        locationIsComplete(profile),
      ].filter(Boolean).length,
  }
  const uncappedTotal = Math.round(Object.values(categories).reduce((sum, score) => sum + score, 0) * 100) / 100
  const total = Math.min(config.customerScore.maximum, uncappedTotal)
  const interpretation = config.customerScore.interpretations.find(
    ({ minimum, maximum }) => total >= minimum && total <= maximum,
  )

  return { total, uncappedTotal, interpretation: interpretation.label, categories, naicsIndustry }
}

export function calculateEvaluation({
  assessmentAnswers,
  profile,
  requestedAddonIds,
  verifiedAnswers,
  recommendedAddonIds = [],
}) {
  if (
    assessmentAnswers.length !== config.assessmentQuestions.length ||
    assessmentAnswers.some((score) => !Number.isInteger(score) || score < 0 || score > 2)
  ) {
    throw new Error(`Provide exactly ${config.assessmentQuestions.length} assessment scores from 0 to 2.`)
  }

  const verified = verifiedAnswers ?? Array(config.assessmentQuestions.length).fill(null)
  if (
    verified.length !== config.assessmentQuestions.length ||
    verified.some((score) => score !== null && (!Number.isInteger(score) || score < 0 || score > 2))
  ) {
    throw new Error(`Verified scores must contain ${config.assessmentQuestions.length} values from 0 to 2 or be blank.`)
  }

  const services = new Map(
    config.serviceCatalog.filter((service) => service.isActive).map((service) => [service.id, service]),
  )
  const resolveAddons = (ids) => {
    if (new Set(ids).size !== ids.length) {
      throw new Error('Add-on selections must not contain duplicates.')
    }
    return ids.map((id) => {
      const service = services.get(id)
      if (!service) throw new Error(`Unknown or inactive add-on: ${id}.`)
      return service
    })
  }
  const requested = resolveAddons(requestedAddonIds)
  const recommended = resolveAddons(recommendedAddonIds)
  if (requested.some(({ id }) => recommended.some((service) => service.id === id))) {
    throw new Error('An add-on cannot be both requested and recommended.')
  }

  const selfReportedScore = assessmentAnswers.reduce((total, score) => total + score, 0)
  const tierEntry = Object.entries(config.tiers).find(
    ([, tier]) => selfReportedScore >= tier.minimumScore && selfReportedScore <= tier.maximumScore,
  )
  const [preliminaryTier, tier] = tierEntry
  const verifiedScore = verified.every((score) => score !== null)
    ? verified.reduce((total, score) => total + score, 0)
    : null
  const requestedServiceValue = requested.reduce((total, service) => total + service.price, 0)
  const maximumSuggestedUpsellValue = recommended.reduce((total, service) => total + service.price, 0)

  return {
    selfReportedScore,
    preliminaryTier,
    tierProgram: tier.program,
    tierProgramPrice: tier.price,
    tierDurationDays: tier.durationDays,
    verifiedScore,
    scoreDifference: verifiedScore === null ? null : selfReportedScore - verifiedScore,
    customerScore: scoreCustomerProfile(profile, requestedAddonIds),
    requestedBusinessAddons: requested.filter(({ category }) => category === 'Business'),
    requestedMarketingAddons: requested.filter(({ category }) => category === 'Marketing'),
    requestedServiceValue,
    recommendedAddons: recommended,
    maximumSuggestedUpsellValue,
    estimatedUpsellValue: null,
    totalEstimatedOpportunity: null,
    combinedOpportunity: null,
  }
}

export { config as evaluationConfig }
