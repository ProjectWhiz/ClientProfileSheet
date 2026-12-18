import { lazy, Suspense, useMemo, useState } from 'react'
import { hasSupabaseConfig, supabase } from './lib/supabaseClient'
import { calculateEvaluation, evaluationConfig } from './lib/evaluation'
import './App.css'

const EmployeePortal = lazy(() => import('./components/EmployeePortal'))

const SERVICE_GROUPS = ['Business', 'Marketing'].map((category) => ({
  title: `${category} Add-ons`,
  items: evaluationConfig.serviceCatalog.filter(
    (service) => service.category === category && service.isActive,
  ),
}))
const formatCurrency = (amount) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)

const initialFormState = {
  dateCreated: new Date().toISOString().slice(0, 10),
  salesRep: '',
  marketingRep: '',
  graphicsItRep: '',
  companyName: '',
  industry: '',
  organizationType: '',
  businessDescription: '',
  contactName: '',
  marketingContact: '',
  marketingPhone: '',
  purchasingContact: '',
  purchasingPhone: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  officePhone: '',
  fax: '',
  mobile: '',
  website: '',
  email: '',
  consultationDate: '',
  basicNeedsGoals: '',
  neededByFirst: '',
  noteFirst: '',
  primaryNeed: '',
  neededBySecond: '',
  noteSecond: '',
}

function App() {
  const [portalMode, setPortalMode] = useState('role')
  const [form, setForm] = useState(initialFormState)
  const [serviceSelections, setServiceSelections] = useState({})
  const [recommendedSelections, setRecommendedSelections] = useState({})
  const [assessmentAnswers, setAssessmentAnswers] = useState(
    Array(evaluationConfig.assessmentQuestions.length).fill(null),
  )
  const [verifiedAnswers, setVerifiedAnswers] = useState(
    Array(evaluationConfig.assessmentQuestions.length).fill(null),
  )
  const [verificationStatuses, setVerificationStatuses] = useState(
    Array(evaluationConfig.assessmentQuestions.length).fill('unverified'),
  )
  const [consultantNotes, setConsultantNotes] = useState('')
  const [currentStep, setCurrentStep] = useState('assessment')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitResult, setSubmitResult] = useState({ type: '', message: '' })

  const hasConfig = hasSupabaseConfig()

  const selectedAddonIds = useMemo(
    () => Object.keys(serviceSelections).filter((serviceId) => serviceSelections[serviceId]),
    [serviceSelections],
  )
  const recommendedAddonIds = useMemo(
    () => Object.keys(recommendedSelections).filter((serviceId) => recommendedSelections[serviceId]),
    [recommendedSelections],
  )
  const totalSelectedServices = selectedAddonIds.length
  const evaluation = useMemo(() => {
    if (assessmentAnswers.some((score) => score === null)) return null
    return calculateEvaluation({
      assessmentAnswers,
      profile: form,
      requestedAddonIds: selectedAddonIds,
      verifiedAnswers,
      recommendedAddonIds,
    })
  }, [assessmentAnswers, form, selectedAddonIds, verifiedAnswers, recommendedAddonIds])

  const handleFieldChange = (event) => {
    const { name, value } = event.target
    setForm((previous) => ({ ...previous, [name]: value }))
  }

  const handleServiceToggle = (event) => {
    const { name, checked } = event.target
    setServiceSelections((previous) => ({ ...previous, [name]: checked }))
    if (checked) {
      setRecommendedSelections((previous) => ({ ...previous, [name]: false }))
    }
  }

  const handleRecommendedToggle = (event) => {
    const { name, checked } = event.target
    setRecommendedSelections((previous) => ({ ...previous, [name]: checked }))
    if (checked) {
      setServiceSelections((previous) => ({ ...previous, [name]: false }))
    }
  }

  const handleAssessmentChange = (index, value) => {
    setAssessmentAnswers((previous) =>
      previous.map((answer, answerIndex) => (answerIndex === index ? Number(value) : answer)),
    )
  }

  const handleVerifiedChange = (index, value) => {
    setVerifiedAnswers((previous) =>
      previous.map((answer, answerIndex) =>
        answerIndex === index ? (value === '' ? null : Number(value)) : answer,
      ),
    )
  }

  const handleVerificationStatusChange = (index, value) => {
    setVerificationStatuses((previous) =>
      previous.map((status, statusIndex) => (statusIndex === index ? value : status)),
    )
  }

  const handleAssessmentContinue = (event) => {
    event.preventDefault()
    if (assessmentAnswers.some((score) => score === null)) return
    setCurrentStep('profile')
    setSubmitResult({ type: '', message: '' })
  }

  const resetForm = (keepSubmitResult = false) => {
    setForm({ ...initialFormState, dateCreated: new Date().toISOString().slice(0, 10) })
    setServiceSelections({})
    setRecommendedSelections({})
    setAssessmentAnswers(Array(evaluationConfig.assessmentQuestions.length).fill(null))
    setVerifiedAnswers(Array(evaluationConfig.assessmentQuestions.length).fill(null))
    setVerificationStatuses(Array(evaluationConfig.assessmentQuestions.length).fill('unverified'))
    setConsultantNotes('')
    setCurrentStep('assessment')
    if (!keepSubmitResult) setSubmitResult({ type: '', message: '' })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!hasConfig || !supabase) {
      setSubmitResult({
        type: 'error',
        message:
          'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.',
      })
      return
    }

    if (!evaluation) return

    const selectedServices = evaluationConfig.serviceCatalog
      .filter((service) => selectedAddonIds.includes(service.id))
      .map((service) => service.name)

    const payload = {
      ...form,
      selectedServices,
      selectedAddonIds,
      assessmentAnswers: evaluationConfig.assessmentQuestions.map((question, index) => ({
        questionId: question.id,
        question: question.question,
        score: assessmentAnswers[index],
      })),
      verifiedAssessment: evaluationConfig.assessmentQuestions.map((question, index) => ({
        questionId: question.id,
        question: question.question,
        selfReportedScore: assessmentAnswers[index],
        verifiedScore: verifiedAnswers[index],
        status: verificationStatuses[index],
      })),
      consultantNotes,
      evaluationSummary: evaluation,
      submittedAt: new Date().toISOString(),
    }

    setIsSubmitting(true)
    setSubmitResult({ type: '', message: '' })

    try {
      const { data, error } = await supabase.functions.invoke('submit-client-profile', {
        body: payload,
      })

      if (error) {
        throw new Error(error.message)
      }

      setSubmitResult({
        type: 'success',
        message: data?.message || 'Profile submitted and sent to service@1ststepbranding.com.',
      })
      resetForm(true)
    } catch (error) {
      setSubmitResult({
        type: 'error',
        message:
          error.message ||
          'Something went wrong while submitting this profile. Please try again.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (portalMode === 'employee') {
    if (!supabase) {
      return (
        <main className="page-shell">
          <section className="portal-card panel">
            <p className="brand-name">1st Step Branding</p>
            <h1>Employee login</h1>
            <p className="submit-message error" role="alert">
              Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.
            </p>
            <button type="button" className="secondary" onClick={() => setPortalMode('role')}>
              Back
            </button>
          </section>
        </main>
      )
    }
    return (
      <Suspense fallback={<main className="page-shell"><section className="portal-card panel">Loading employee portal…</section></main>}>
        <EmployeePortal onBackToRoles={() => setPortalMode('role')} />
      </Suspense>
    )
  }

  if (portalMode === 'role') {
    return (
      <main className="page-shell">
        <div className="bg-shape bg-shape-left" aria-hidden="true"></div>
        <div className="bg-shape bg-shape-right" aria-hidden="true"></div>
        <section className="portal-card role-choice panel">
          <p className="brand-name">1st Step Branding</p>
          <h1>Welcome</h1>
          <p className="section-description">Choose how you would like to continue.</p>
          <button type="button" className="role-choice-button" onClick={() => setPortalMode('client')}>
            <span>I'm a client</span>
            <small>Start the readiness assessment and client profile sheet.</small>
          </button>
          <button type="button" className="role-choice-button" onClick={() => setPortalMode('employee')}>
            <span>I'm an affiliate</span>
            <small>Sign in to review completed client assessments and profiles.</small>
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="page-shell">
      <div className="bg-shape bg-shape-left" aria-hidden="true"></div>
      <div className="bg-shape bg-shape-right" aria-hidden="true"></div>

      <form
        className="client-form"
        onSubmit={currentStep === 'assessment' ? handleAssessmentContinue : handleSubmit}
      >
        <header className="form-header">
          <div>
            <p className="brand-name">1st Step Branding</p>
            <p className="step-indicator">
              Step {currentStep === 'assessment' ? '1 of 2' : '2 of 2'} ·{' '}
              {currentStep === 'assessment' ? 'Client Readiness Assessment' : 'Client Profile'}
            </p>
          </div>
          <button
            type="button"
            className="secondary role-switch-button"
            onClick={() => setPortalMode('role')}
          >
            Change role
          </button>
          <h1>{currentStep === 'assessment' ? 'Client Readiness Assessment' : 'Client Profile Form'}</h1>
        </header>

        {submitResult.message ? (
          <p className={`submit-message ${submitResult.type}`} role="status">
            {submitResult.message}
          </p>
        ) : null}

        {currentStep === 'assessment' ? (
          <>
            <section className="panel assessment-intro">
              <h2>Tell us how your business is established</h2>
              <p>
                Choose one answer for each question. Your answers are kept as the self-reported
                assessment; a consultant may record a separate verified score later.
              </p>
              <p className="score-preview">
                Current self-reported score: {assessmentAnswers.reduce((total, score) => total + (score ?? 0), 0)}
                /20 · {assessmentAnswers.filter((score) => score !== null).length}/10 answered
              </p>
            </section>

            {evaluationConfig.assessmentQuestions.map((question, index) => (
              <section key={question.id} className="panel assessment-question">
                <h2>{index + 1}. {question.question}</h2>
                <div className="assessment-options">
                  {question.criteria.map((criterion, score) => (
                    <label className="assessment-option" key={score}>
                      <input
                        type="radio"
                        name={question.id}
                        value={score}
                        checked={assessmentAnswers[index] === score}
                        onChange={(event) => handleAssessmentChange(index, event.target.value)}
                      />
                      <span className="score-level">{score} · {['Not established', 'Developing', 'Established'][score]}</span>
                      <span>{criterion}</span>
                    </label>
                  ))}
                </div>
              </section>
            ))}

            <section className="panel submit-panel">
              <div className="button-row">
                <button type="button" className="secondary" onClick={resetForm}>Reset</button>
                <button
                  type="submit"
                  className="primary"
                  disabled={assessmentAnswers.some((score) => score === null)}
                >
                  Continue to Client Profile
                </button>
              </div>
              {assessmentAnswers.some((score) => score === null) ? (
                <p className="field-hint">Answer all 10 questions to continue.</p>
              ) : null}
            </section>
          </>
        ) : (
          <>
        <section className="panel">
          <div className="step-navigation">
            <button type="button" className="secondary" onClick={() => setCurrentStep('assessment')}>
              Back to Assessment
            </button>
            <p>Assessment saved: {evaluation?.selfReportedScore}/20 · {evaluation?.preliminaryTier} preliminary tier</p>
          </div>
        </section>
        <section className="panel">
          <h2>Customer Information</h2>
          <div className="grid three">
            <label>
              Sales Rep / Sales Rep#
              <input name="salesRep" value={form.salesRep} onChange={handleFieldChange} />
            </label>
            <label>
              Marketing Rep /Marketing Rep#
              <input
                name="marketingRep"
                value={form.marketingRep}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Graphics-IT Rep /Graphics-IT Rep#
              <input
                name="graphicsItRep"
                value={form.graphicsItRep}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <div className="grid two">
            <label>
              Company Name
              <input name="companyName" value={form.companyName} onChange={handleFieldChange} />
            </label>
            <label>
              Date Created
              <input
                type="date"
                name="dateCreated"
                value={form.dateCreated}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <div className="grid two">
            <label>
              Industry
              <input name="industry" value={form.industry} onChange={handleFieldChange} />
              <small className="field-hint">
                Use a full 2022 NAICS industry title or six-digit code to earn the exact-match bonus.
              </small>
            </label>
            <fieldset>
              <legend>Organization Type</legend>
              <div className="inline-options">
                {['Non-Profit', 'Small Biz', 'Corp'].map((type) => (
                  <label key={type} className="option-pill">
                    <input
                      type="radio"
                      name="organizationType"
                      value={type}
                      checked={form.organizationType === type}
                      onChange={handleFieldChange}
                    />
                    {type}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <label>
            Business Description
            <textarea
              name="businessDescription"
              value={form.businessDescription}
              onChange={handleFieldChange}
              rows={4}
              placeholder="Describe what the business does, its products or services, and who it serves."
            />
          </label>

          <div className="grid two">
            <label>
              Contact Name
              <input name="contactName" value={form.contactName} onChange={handleFieldChange} />
            </label>
            <div></div>
          </div>

          <div className="grid two">
            <label>
              Marketing Contact
              <input
                name="marketingContact"
                value={form.marketingContact}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Phone
              <input
                name="marketingPhone"
                value={form.marketingPhone}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <div className="grid two">
            <label>
              Purchasing Contact
              <input
                name="purchasingContact"
                value={form.purchasingContact}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Phone
              <input
                name="purchasingPhone"
                value={form.purchasingPhone}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <label>
            Address
            <input name="address" value={form.address} onChange={handleFieldChange} />
          </label>

          <div className="grid three">
            <label>
              City
              <input name="city" value={form.city} onChange={handleFieldChange} />
            </label>
            <label>
              State
              <input name="state" value={form.state} onChange={handleFieldChange} />
            </label>
            <label>
              Zip
              <input name="zip" value={form.zip} onChange={handleFieldChange} />
            </label>
          </div>

          <div className="grid three">
            <label>
              Office#
              <input name="officePhone" value={form.officePhone} onChange={handleFieldChange} />
            </label>
            <label>
              Fax#
              <input name="fax" value={form.fax} onChange={handleFieldChange} />
            </label>
            <label>
              Mobile#
              <input name="mobile" value={form.mobile} onChange={handleFieldChange} />
            </label>
          </div>

          <div className="grid two">
            <label>
              Website
              <input name="website" value={form.website} onChange={handleFieldChange} />
            </label>
            <label>
              E-Mail
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleFieldChange}
              />
            </label>
          </div>
        </section>

        <section className="panel">
          <h2>Business Needs and Goals</h2>
          <div className="grid two">
            <label>
              Business Assessment / Consultation Date
              <input
                type="date"
                name="consultationDate"
                value={form.consultationDate}
                onChange={handleFieldChange}
              />
            </label>
            <div></div>
          </div>

          <label>
            Goals and Context
            <textarea
              name="basicNeedsGoals"
              value={form.basicNeedsGoals}
              onChange={handleFieldChange}
              rows={3}
            />
          </label>

          <div className="grid two">
            <label>
              Needed By
              <input
                type="date"
                name="neededByFirst"
                value={form.neededByFirst}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Note
              <input name="noteFirst" value={form.noteFirst} onChange={handleFieldChange} />
            </label>
          </div>

          <label>
            Primary / Current Need
            <input name="primaryNeed" value={form.primaryNeed} onChange={handleFieldChange} />
          </label>

          <div className="grid two">
            <label>
              Needed By
              <input
                type="date"
                name="neededBySecond"
                value={form.neededBySecond}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Note
              <input name="noteSecond" value={form.noteSecond} onChange={handleFieldChange} />
            </label>
          </div>
        </section>

        <section className="panel">
          <div className="section-heading-row">
            <h2>Requested Add-ons</h2>
            <p>{totalSelectedServices} selected</p>
          </div>
          <p className="section-description">
            Select any additional Business or Marketing services you are interested in. Their
            estimated value is summarized separately from the recommended tier program.
          </p>
          <div className="services-grid">
            {SERVICE_GROUPS.map((group) => (
              <section key={group.title} className="service-card">
                <h3>{group.title}</h3>
                <div className="checkbox-list">
                  {group.items.map((service) => (
                    <label key={service.id} className="checkbox-item service-option">
                      <input
                        type="checkbox"
                        name={service.id}
                        checked={Boolean(serviceSelections[service.id])}
                        onChange={handleServiceToggle}
                      />
                      <span>
                        <strong>{service.name}</strong>
                        <small>{service.description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </section>

        <section className="panel evaluation-report">
          <h2>Preliminary Evaluation Summary</h2>
          <p className="section-description">
            The readiness tier is a preliminary recommendation only. The consultant makes the
            final tier decision after reviewing goals, budget, industry, and business needs.
          </p>
          <div className="evaluation-metrics">
            <div><span>Self-reported readiness</span><strong>{evaluation?.selfReportedScore}/20</strong></div>
            <div><span>Preliminary tier</span><strong>{evaluation?.preliminaryTier} · {evaluation?.tierProgram}</strong></div>
            <div><span>Tier program starting price</span><strong>{formatCurrency(evaluation?.tierProgramPrice ?? 0)} / {evaluation?.tierDurationDays} days</strong></div>
            <div><span>Customer Score</span><strong>{evaluation?.customerScore.total.toFixed(2)}/10</strong></div>
            <div><span>Profile context</span><strong>{evaluation?.customerScore.interpretation}</strong></div>
            <div>
              <span>2022 NAICS match</span>
              <strong>
                {evaluation?.customerScore.naicsIndustry
                  ? `${evaluation.customerScore.naicsIndustry.code} · ${evaluation.customerScore.naicsIndustry.title}`
                  : 'No exact six-digit match'}
              </strong>
            </div>
            <div><span>Requested add-on value</span><strong>{formatCurrency(evaluation?.requestedServiceValue ?? 0)}</strong></div>
            <div><span>Recommended add-on prices</span><strong>{formatCurrency(evaluation?.maximumSuggestedUpsellValue ?? 0)}</strong></div>
          </div>
          <h3>Customer Score breakdown</h3>
          <div className="score-breakdown">
            {evaluationConfig.customerScore.categories.map((category) => (
              <div key={category.id}>
                <span>{category.label} <small>({category.criteria})</small></span>
                <strong>{evaluation?.customerScore.categories[category.id].toFixed(2)} / {category.maximum}</strong>
              </div>
            ))}
          </div>
          <p className="valuation-note">
            Estimated upsell value and total opportunity are not calculated until enough
            acceptance-history data exists to estimate service probabilities. The program price
            remains separate from requested add-on value. Customer Score receives 0.5 Business
            Identity points for an exact 2022 NAICS code or full industry-title match and is capped
            at 10.
          </p>
        </section>

        <section className="panel consultant-review">
          <h2>Consultant Review (Optional)</h2>
          <p className="section-description">
            Use after reviewing the client’s answers and available evidence. Verified scores and
            statuses are stored separately and never replace self-reported answers.
          </p>
          {evaluationConfig.assessmentQuestions.map((question, index) => (
            <div className="verification-row" key={question.id}>
              <span>{question.question}<small>Client score: {assessmentAnswers[index]}</small></span>
              <label>
                Verification status
                <select
                  value={verificationStatuses[index]}
                  onChange={(event) => handleVerificationStatusChange(index, event.target.value)}
                >
                  <option value="unverified">Unverified</option>
                  <option value="verified">Verified</option>
                  <option value="unavailable">Unavailable</option>
                </select>
              </label>
              <label>
                Consultant score
                <select
                  value={verifiedAnswers[index] ?? ''}
                  onChange={(event) => handleVerifiedChange(index, event.target.value)}
                >
                  <option value="">Not scored</option>
                  {[0, 1, 2].map((score) => <option key={score} value={score}>{score}</option>)}
                </select>
              </label>
            </div>
          ))}
          <p className="verified-summary">
            Verified score: {evaluation?.verifiedScore ?? 'Incomplete'} / 20
            {evaluation?.scoreDifference !== null ? ` · Self-reported minus verified: ${evaluation?.scoreDifference}` : ''}
          </p>
          <label>
            Consultant notes
            <textarea value={consultantNotes} onChange={(event) => setConsultantNotes(event.target.value)} rows={3} />
          </label>
          <h3>Recommended additional services</h3>
          <p className="section-description">Select recommendations separately from services the client requested.</p>
          <div className="checkbox-list recommendation-list">
            {evaluationConfig.serviceCatalog.filter((service) => (
              service.isActive && !selectedAddonIds.includes(service.id)
            )).map((service) => (
              <label key={service.id} className="checkbox-item">
                <input
                  type="checkbox"
                  name={service.id}
                  checked={Boolean(recommendedSelections[service.id])}
                  onChange={handleRecommendedToggle}
                />
                <span>{service.name}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="panel submit-panel">
          {!hasConfig ? (
            <p className="warning-banner">
              Supabase environment variables are missing. Add VITE_SUPABASE_URL and
              VITE_SUPABASE_ANON_KEY in .env before submitting.
            </p>
          ) : null}

          <div className="button-row">
            <button type="button" className="secondary" onClick={() => setCurrentStep('assessment')}>
              Back to Assessment
            </button>
            <button type="button" className="secondary" onClick={resetForm}>
              Reset
            </button>
            <button type="submit" className="primary" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting...' : 'Submit Client Evaluation'}
            </button>
          </div>
        </section>
          </>
        )}
      </form>
    </main>
  )
}

export default App
