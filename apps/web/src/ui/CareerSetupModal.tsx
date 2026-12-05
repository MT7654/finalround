import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  FileText,
  HeartHandshake,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOSSES,
  type DifficultyMode,
  type EncounterId,
  type JobCompetency,
  type JobProfile,
  type SourceFact,
} from '@final-round/shared';
import { getCareerEncounterPack, useGameStore } from '../game/store';

const SAMPLE_UX_DESIGNER = `Senior Product & UX Designer — Northstar Civic Labs (Hybrid)

About the Role:
We are hiring a Senior Product & UX Designer to lead end-to-end user research, workflow simplification, and design system governance for our citizen-facing service portals.

Core Responsibilities:
- Plan and run moderated usability studies and contextual user interviews to uncover friction in multi-step applications.
- Partner closely with Product Managers and Frontend Engineers to ship accessible (WCAG 2.1 AA) interactive prototypes and production UI.
- Define measurable UX metrics (task completion rate, time-on-task, error recovery) and present trade-offs to executive stakeholders.
- Mentor two mid-level designers through weekly design critiques without formal line-management reporting lines.

Required Qualifications:
- 4+ years shipping complex web applications with documented measurable user outcomes.
- Strong portfolio demonstrating problem framing, iterative wireframing, and Figma component systems.
- Proven track record resolving conflicting stakeholder priorities between compliance, speed, and usability.

Preferred:
- Experience with public-sector or regulated fintech onboarding flows.`;

const SAMPLE_PROCUREMENT_MANAGER = `Regional Procurement & Vendor Operations Manager — Harborline Logistics

Role Overview:
Harborline Logistics is seeking a Regional Procurement Manager to oversee $12M in annual supplier spend across warehousing, freight carriers, and packaging partners.

Key Responsibilities:
- Lead competitive RFPs, supplier benchmarking, and contract SLA negotiations to deliver 8–12% cost efficiency without degrading on-time delivery.
- Conduct quarterly business reviews (QBRs) with top 15 strategic vendors and audit invoice compliance against contracted terms.
- Collaborate with Finance (margin protection) and Operations (supply resilience and safety stock) to balance unit cost against disruption risk.
- Maintain clear audit documentation and executive spend dashboards for leadership review.

Required Qualifications:
- 5+ years in strategic sourcing, procurement operations, or supply chain vendor management.
- Demonstrated history of measurable cost savings and SLA turnaround improvements backed by audit records.
- Clear, concise executive communication under tight quarter-end timelines.

Preferred:
- Familiarity with ERP spend analytics and dual-sourcing resilience frameworks.`;

function tierBadgeClass(tier?: 'required' | 'preferred' | 'inferred'): string {
  if (tier === 'required') return 'pill-crimson';
  if (tier === 'preferred') return 'pill-teal';
  return 'pill-amber';
}

export const CareerSetupModal: React.FC = () => {
  const {
    careerSetupOpen,
    setCareerSetupOpen,
    careerProfile,
    careerProfileSource,
    careerPlan,
    careerLoading,
    careerError,
    preNervousness,
    setPreNervousness,
    extractJobProfile,
    confirmJobProfile,
    generateCareerPlan,
    startCareerRun,
    deleteCareerProfile,
  } = useGameStore();

  const [step, setStep] = useState<1 | 2>(1);
  const [showProfileEditor, setShowProfileEditor] = useState(false);

  // Step 1 form state
  const [jobText, setJobText] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [seniority, setSeniority] = useState('');
  const [consent, setConsent] = useState(false);
  const [includeNervousness, setIncludeNervousness] = useState(false);

  // Step 2 editable profile state
  const [editRole, setEditRole] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editSeniority, setEditSeniority] = useState<JobProfile['seniority']>('unknown');
  const [editResponsibilities, setEditResponsibilities] = useState<SourceFact[]>([]);
  const [editCompetencies, setEditCompetencies] = useState<JobCompetency[]>([]);
  const [newRequirementText, setNewRequirementText] = useState('');
  const [newRequirementTier, setNewRequirementTier] = useState<'required' | 'preferred' | 'inferred'>('required');

  // Step 3 launch state (defaults to Warm-up / relaxed!)
  const [launchDifficulty, setLaunchDifficulty] = useState<DifficultyMode>('relaxed');
  const [withGrounding, setWithGrounding] = useState(true);

  useEffect(() => {
    if (!careerSetupOpen) return;
    setShowProfileEditor(false);
    if (careerPlan && careerProfile) {
      setStep(2);
    } else {
      setStep(1);
    }
  }, [careerSetupOpen, careerProfile, careerPlan]);

  useEffect(() => {
    if (!careerProfile) return;
    setEditRole(careerProfile.roleTitle ?? '');
    setEditCompany(careerProfile.companyName ?? '');
    setEditSeniority(careerProfile.seniority ?? 'unknown');
    setEditResponsibilities(careerProfile.responsibilities ?? []);
    setEditCompetencies(careerProfile.competencies ?? []);
  }, [careerProfile]);

  if (!careerSetupOpen) return null;

  const charCount = jobText.trim().length;
  const canExtract = charCount >= 50 && charCount <= 20000 && consent && !careerLoading;

  const handleLoadSample = (kind: 'ux' | 'procurement') => {
    if (kind === 'ux') {
      setJobText(SAMPLE_UX_DESIGNER);
      setRoleTitle('Senior Product & UX Designer');
      setCompanyName('Northstar Civic Labs');
      setSeniority('senior');
    } else {
      setJobText(SAMPLE_PROCUREMENT_MANAGER);
      setRoleTitle('Regional Procurement Manager');
      setCompanyName('Harborline Logistics');
      setSeniority('lead');
    }
  };

  const handleExtract = async () => {
    if (!canExtract) return;
    const profile = await extractJobProfile({
      jobText: jobText.trim(),
      roleTitle: roleTitle.trim() || undefined,
      companyName: companyName.trim() || undefined,
      seniority: seniority.trim() || undefined,
      consent: true,
    });
    if (!profile) return;
    const confirmed = await confirmJobProfile({
      roleTitle: profile.roleTitle,
      companyName: profile.companyName,
      seniority: profile.seniority,
      responsibilities: profile.responsibilities,
      competencies: profile.competencies,
      userConfirmed: true,
    });
    if (!confirmed) return;
    const plan = await generateCareerPlan(launchDifficulty);
    if (plan) {
      setShowProfileEditor(false);
      setStep(2);
    }
  };

  const handleAddRequirement = () => {
    const clean = newRequirementText.trim();
    if (!clean) return;
    const item: SourceFact = {
      id: `user_req_${Date.now()}`,
      text: clean,
      origin: 'user',
      confirmed: true,
    };
    setEditResponsibilities((prev) => [...prev, item]);
    setNewRequirementText('');
  };

  const handleConfirmAndBuild = async () => {
    const updated = await confirmJobProfile({
      roleTitle: editRole.trim() || careerProfile?.roleTitle || 'Target Role',
      companyName: editCompany.trim() || undefined,
      seniority: editSeniority,
      responsibilities: editResponsibilities,
      competencies: editCompetencies,
      userConfirmed: true,
    });
    if (!updated) return;
    const plan = await generateCareerPlan(launchDifficulty);
    if (plan) {
      setShowProfileEditor(false);
      setStep(2);
    }
  };

  const handleDeleteProfile = async () => {
    await deleteCareerProfile();
    setStep(1);
    setJobText('');
    setRoleTitle('');
    setCompanyName('');
    setSeniority('');
    setConsent(false);
  };

  const playableFloors: EncounterId[] = ['deadline', 'doubtfire', 'hydra'];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="career-setup-title"
      onClick={() => setCareerSetupOpen(false)}
    >
      <div
        className="modal-window p5-modal"
        style={{ width: 'min(960px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Persona 5 crimson slash */}
        <div className="modal-header p5-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <div className="p5-step-badge">0{step}</div>
            <div>
              <div className="eyebrow" style={{ color: '#ff3b3f' }}>
                CAREER MODE // PRIVATE INTERVIEW REHEARSAL
              </div>
              <h2 id="career-setup-title" style={{ margin: '0.12rem 0 0', fontSize: '1.18rem' }}>
                {step === 1 && 'Step 1 — Paste Job Description'}
                {step === 2 && 'Step 2 — Launch Tailored Rehearsal'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close Career Mode setup"
            onClick={() => setCareerSetupOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        {/* Step Indicator Bar (2 fast steps) */}
        <div className="p5-stepper" aria-label="Setup progress" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          {[
            { n: 1, label: '1. Job Posting' },
            { n: 2, label: '2. Launch Rehearsal' },
          ].map((item) => (
            <div
              key={item.n}
              className={`p5-step-item ${step === item.n ? 'active' : step > item.n ? 'done' : ''}`}
            >
              {step > item.n ? <Check size={12} /> : null}
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {careerError && (
            <div
              role="alert"
              style={{
                padding: '0.65rem 0.85rem',
                borderLeft: '3px solid #ff2a2a',
                background: 'rgba(127, 29, 29, 0.45)',
                color: '#fecaca',
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={15} />
              <span>{careerError}</span>
            </div>
          )}

          {/* ==================== STEP 1 (ZERO-SCROLL 2-COLUMN LAYOUT) ==================== */}
          {step === 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.35fr) minmax(260px, 1fr)',
                gap: '1rem',
                alignItems: 'stretch',
              }}
            >
              {/* Left Column: Samples + Job Description Textarea */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="label-muted">SAMPLES:</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleLoadSample('ux')}
                  >
                    <FileText size={13} /> UX Designer
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleLoadSample('procurement')}
                  >
                    <Briefcase size={13} /> Procurement Manager
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
                    <label htmlFor="career-job-text" className="label-muted">
                      JOB POSTING TEXT (50–20,000 CHARS)
                    </label>
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.7rem',
                        color: charCount >= 50 && charCount <= 20000 ? '#6ee7b7' : 'var(--text-muted)',
                      }}
                    >
                      {charCount.toLocaleString()} / 20,000
                    </span>
                  </div>
                  <textarea
                    id="career-job-text"
                    rows={10}
                    value={jobText}
                    onChange={(e) => setJobText(e.target.value)}
                    placeholder="Paste the job description, responsibilities, and qualifications here..."
                    style={{
                      width: '100%',
                      flex: 1,
                      minHeight: '220px',
                      padding: '0.65rem 0.8rem',
                      borderRadius: 'var(--radius-xs)',
                      border: '1px solid var(--border-strong)',
                      background: '#0b0d11',
                      color: 'var(--text-primary)',
                      fontSize: '0.82rem',
                      lineHeight: 1.45,
                      resize: 'none',
                    }}
                  />
                </div>
              </div>

              {/* Right Column: Privacy, Optional Metadata, Check-In & Consent */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', justifyContent: 'space-between' }}>
                <div
                  style={{
                    padding: '0.55rem 0.72rem',
                    borderLeft: '3px solid var(--brass)',
                    background: 'rgba(212, 162, 76, 0.08)',
                    fontSize: '0.74rem',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--brass-bright)', fontWeight: 700, marginBottom: '0.15rem' }}>
                    <ShieldCheck size={13} /> Private Practice Simulation
                  </div>
                  Not an employer screening tool. Text is sent to Google Gemini only to build your private rehearsal.
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div>
                    <label htmlFor="career-role" className="label-muted" style={{ display: 'block', marginBottom: '0.18rem' }}>
                      ROLE TITLE (OPTIONAL)
                    </label>
                    <input
                      id="career-role"
                      type="text"
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="e.g. Product Designer"
                      className="p5-field-input"
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.85fr', gap: '0.45rem' }}>
                    <div>
                      <label htmlFor="career-company" className="label-muted" style={{ display: 'block', marginBottom: '0.18rem' }}>
                        COMPANY (OPTIONAL)
                      </label>
                      <input
                        id="career-company"
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Northstar Labs"
                        className="p5-field-input"
                      />
                    </div>
                    <div>
                      <label htmlFor="career-seniority" className="label-muted" style={{ display: 'block', marginBottom: '0.18rem' }}>
                        SENIORITY
                      </label>
                      <input
                        id="career-seniority"
                        type="text"
                        value={seniority}
                        onChange={(e) => setSeniority(e.target.value)}
                        placeholder="Mid / Senior"
                        className="p5-field-input"
                      />
                    </div>
                  </div>
                </div>

                {/* Compact Optional Nervousness Check-In */}
                <div
                  style={{
                    padding: '0.55rem 0.72rem',
                    borderRadius: 'var(--radius-xs)',
                    border: '1px solid var(--border-hairline)',
                    background: 'rgba(22, 24, 29, 0.72)',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      cursor: 'pointer',
                      fontSize: '0.76rem',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <HeartHandshake size={14} color="#5eead4" />
                      <strong>Nervousness check-in</strong> (optional)
                    </span>
                    <input
                      type="checkbox"
                      checked={includeNervousness}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setIncludeNervousness(next);
                        setPreNervousness(next ? (preNervousness ?? 6) : null);
                      }}
                      style={{ width: 15, height: 15, accentColor: '#ff2a2a' }}
                    />
                  </label>

                  {includeNervousness && (
                    <div style={{ marginTop: '0.4rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: '0.15rem' }}>
                        <span className="mono">0 · Calm</span>
                        <span className="mono" style={{ color: 'var(--brass-bright)', fontWeight: 700 }}>
                          {preNervousness ?? 6} / 10
                        </span>
                        <span className="mono">10 · Nervous</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={1}
                        value={preNervousness ?? 6}
                        onChange={(e) => setPreNervousness(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#ff2a2a' }}
                        aria-label="Pre-interview nervousness level from 0 to 10"
                      />
                    </div>
                  )}
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    fontSize: '0.75rem',
                    color: 'var(--text-primary)',
                    lineHeight: 1.38,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    style={{ marginTop: '0.12rem', width: 15, height: 15, flexShrink: 0, accentColor: '#ff2a2a' }}
                  />
                  <span>
                    I consent to sending this job description text to Google Gemini to generate my private practice rehearsal.
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* ==================== STEP 2 (INLINE OPTIONAL EDITOR) ==================== */}
          {step === 2 && showProfileEditor && careerProfile && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Review, edit, or remove any extracted requirement before we build your campaign.
                </span>
                <span className={`pill ${careerProfileSource === 'gemini' ? 'pill-emerald' : 'pill-amber'}`}>
                  <Sparkles size={11} /> SOURCE: {(careerProfileSource ?? 'gemini').toUpperCase()}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                <div>
                  <label className="label-muted" style={{ display: 'block', marginBottom: '0.2rem' }}>ROLE TITLE</label>
                  <input
                    type="text"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="p5-field-input"
                  />
                </div>
                <div>
                  <label className="label-muted" style={{ display: 'block', marginBottom: '0.2rem' }}>COMPANY</label>
                  <input
                    type="text"
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    className="p5-field-input"
                  />
                </div>
                <div>
                  <label className="label-muted" style={{ display: 'block', marginBottom: '0.2rem' }}>SENIORITY</label>
                  <select
                    value={editSeniority}
                    onChange={(e) => setEditSeniority(e.target.value as JobProfile['seniority'])}
                    className="p5-field-input"
                  >
                    <option value="entry">Entry</option>
                    <option value="mid">Mid</option>
                    <option value="senior">Senior</option>
                    <option value="lead">Lead</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>

              {/* Responsibilities */}
              <div>
                <div className="eyebrow" style={{ marginBottom: '0.45rem' }}>
                  RESPONSIBILITIES &amp; REQUIREMENTS ({editResponsibilities.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {editResponsibilities.map((item, idx) => (
                    <div
                      key={item.id}
                      style={{
                        padding: '0.6rem 0.72rem',
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--border-hairline)',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <button
                          type="button"
                          className={`btn btn-sm btn-icon ${item.confirmed !== false ? 'btn-teal' : ''}`}
                          title="Toggle confirm"
                          onClick={() =>
                            setEditResponsibilities((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, confirmed: r.confirmed === false } : r
                              )
                            )
                          }
                        >
                          <Check size={12} />
                        </button>
                        <input
                          type="text"
                          value={item.text}
                          onChange={(e) =>
                            setEditResponsibilities((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r))
                            )
                          }
                          className="p5-field-input"
                          style={{ flex: 1, padding: '0.32rem 0.5rem' }}
                        />
                        <span className={`pill ${item.origin === 'user' ? 'pill-emerald' : 'pill-amber'}`}>
                          {item.origin.toUpperCase()}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Remove requirement"
                          onClick={() =>
                            setEditResponsibilities((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {item.sourceExcerpt && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', paddingLeft: '2.3rem', fontStyle: 'italic' }}>
                          Posting excerpt: “{item.sourceExcerpt}”
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Add Requirement inline */}
                <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.55rem' }}>
                  <input
                    type="text"
                    value={newRequirementText}
                    onChange={(e) => setNewRequirementText(e.target.value)}
                    placeholder="Add a custom requirement or responsibility..."
                    className="p5-field-input"
                    style={{ flex: 1 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddRequirement();
                      }
                    }}
                  />
                  <select
                    value={newRequirementTier}
                    onChange={(e) =>
                      setNewRequirementTier(e.target.value as 'required' | 'preferred' | 'inferred')
                    }
                    className="p5-field-input"
                    style={{ width: '125px' }}
                    aria-label="Requirement tier"
                  >
                    <option value="required">REQUIRED</option>
                    <option value="preferred">PREFERRED</option>
                    <option value="inferred">INFERRED</option>
                  </select>
                  <button type="button" className="btn btn-sm" onClick={handleAddRequirement}>
                    <Plus size={14} /> Add
                  </button>
                </div>
              </div>

              {/* Competencies */}
              {editCompetencies.length > 0 && (
                <div>
                  <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>
                    CORE COMPETENCIES ({editCompetencies.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {editCompetencies.map((comp) => (
                      <span
                        key={comp.id}
                        className={`pill ${tierBadgeClass(comp.importance)}`}
                        style={{ padding: '0.28rem 0.55rem', gap: '0.4rem' }}
                      >
                        <span>{comp.label}</span>
                        <span style={{ opacity: 0.7 }}>({comp.importance.toUpperCase()})</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditCompetencies((prev) => prev.filter((c) => c.id !== comp.id))
                          }
                          aria-label={`Remove ${comp.label}`}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'inherit',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'inline-flex',
                          }}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Unknowns notice */}
              {careerProfile.unknowns && careerProfile.unknowns.length > 0 && (
                <div
                  style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: 'var(--radius-xs)',
                    border: '1px dashed var(--border-strong)',
                    background: 'rgba(16, 18, 22, 0.7)',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong style={{ color: 'var(--brass-bright)' }}>Not stated in posting:</strong>{' '}
                  {careerProfile.unknowns.join(' · ')}
                </div>
              )}
            </>
          )}

          {/* ==================== STEP 2 LOADING BAR (NEVER BLANK) ==================== */}
          {step === 2 && !showProfileEditor && (careerLoading || !careerProfile || !careerPlan) && (
            <div className="p5-loading-panel" role="status" aria-live="polite">
              <div className="eyebrow" style={{ color: '#ff6b6b' }}>
                {careerPlan ? 'INITIALIZING 3D APEX LOBBY...' : 'BUILDING YOUR TAILORED REHEARSAL...'}
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {careerPlan
                  ? `Loading ${careerProfile?.roleTitle ?? 'Target Role'} dossiers & executive floors`
                  : 'Extracting role competencies, interview questions & tailored lobby intel'}
              </div>
              <div className="p5-loading-track">
                <div className="p5-loading-fill" />
              </div>
              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {careerPlan
                  ? 'PREPARING LIVE VOICE SESSION · 3 EXECUTIVE FLOORS READY'
                  : 'POWERED BY GEMINI · PRIVATE SESSION · ZERO DATA RETENTION'}
              </div>
            </div>
          )}

          {/* ==================== STEP 2 (LAUNCH REHEARSAL) ==================== */}
          {step === 2 && !showProfileEditor && !careerLoading && careerProfile && careerPlan && (
            <>
              <div
                style={{
                  padding: '0.7rem 0.9rem',
                  borderLeft: '3px solid #ff2a2a',
                  background: 'rgba(255, 42, 42, 0.08)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <div className="eyebrow" style={{ color: '#ff6b6b' }}>CONFIRMED TARGET ROLE</div>
                  <strong style={{ fontSize: '1rem' }}>
                    {careerProfile.roleTitle}
                    {careerProfile.companyName ? ` · ${careerProfile.companyName}` : ''}
                  </strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="pill pill-emerald">
                    <CheckCircle2 size={11} />{' '}
                    {careerPlan.encounters.reduce((sum, e) => sum + e.artifacts.length, 0)} TAILORED
                    LOBBY FILES READY
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowProfileEditor(true)}
                  >
                    Edit Role Profile
                  </button>
                </div>
              </div>

              {/* 3 Tailored Playable Rounds */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div className="eyebrow">PLAYABLE INTERVIEW ROUNDS (TAILORED TO YOUR ROLE)</div>
                {playableFloors.map((id) => {
                  const boss = BOSSES[id];
                  const pack = getCareerEncounterPack(careerPlan, id);
                  return (
                    <div key={id} className="floor-card playable" style={{ padding: '0.7rem 0.9rem' }}>
                      <div className="floor-number" style={{ fontSize: '1.05rem' }}>
                        F{boss.floor}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <strong>{boss.name}</strong>
                          <span className="pill pill-amber">{boss.archetype}</span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {pack?.challenge.instructions ?? boss.challengeInstructions}
                        </div>
                      </div>
                      <span className="pill pill-emerald">READY</span>
                    </div>
                  );
                })}

              </div>

              {/* Warm-Up Default Difficulty Selector */}
              <div>
                <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>
                  PRACTICE DIFFICULTY (DEFAULT: WARM-UP)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {[
                    {
                      id: 'relaxed' as DifficultyMode,
                      title: 'Warm-up (Recommended)',
                      desc: 'Relaxed timer, fewer interruptions, question preview, zero retry/text penalty.',
                    },
                    {
                      id: 'standard' as DifficultyMode,
                      title: 'Standard',
                      desc: 'Realistic interview pacing with live tension meters.',
                    },
                    {
                      id: 'nightmare' as DifficultyMode,
                      title: 'Nightmare',
                      desc: 'No meters visible. High-pressure executive grilling.',
                    },
                  ].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setLaunchDifficulty(d.id)}
                      style={{
                        textAlign: 'left',
                        padding: '0.6rem 0.72rem',
                        borderRadius: 'var(--radius-xs)',
                        border: `1px solid ${launchDifficulty === d.id ? '#ff2a2a' : 'var(--border-hairline)'}`,
                        background: launchDifficulty === d.id ? 'rgba(255,42,42,0.14)' : 'var(--bg-surface)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>{d.title}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.18rem' }}>
                        {d.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={withGrounding}
                  onChange={(e) => setWithGrounding(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: '#ff2a2a' }}
                />
                <span>Start with 15-second grounding countdown (skippable anytime)</span>
              </label>
            </>
          )}
        </div>

        {/* Footer — 2 fast steps */}
        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {step === 2 && !showProfileEditor && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(1)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleDeleteProfile()}
                >
                  <Trash2 size={14} /> Delete Private Profile
                </button>
              </>
            )}
            {step === 2 && showProfileEditor && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowProfileEditor(false)}>
                <ArrowLeft size={14} /> Cancel Edit
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.55rem' }}>
            {step === 1 && (
              <button
                type="button"
                className="btn btn-p5-crimson"
                disabled={!canExtract}
                onClick={() => void handleExtract()}
              >
                {careerLoading ? 'Building Tailored Rehearsal...' : 'Build Tailored Rehearsal'}
                <ArrowRight size={15} />
              </button>
            )}

            {step === 2 && showProfileEditor && (
              <button
                type="button"
                className="btn btn-p5-crimson"
                disabled={careerLoading}
                onClick={() => void handleConfirmAndBuild()}
              >
                {careerLoading ? 'Updating Campaign...' : 'Save & Rebuild Campaign'}
                <ArrowRight size={15} />
              </button>
            )}

            {step === 2 && !showProfileEditor && (
              <button
                type="button"
                className="btn btn-p5-crimson"
                disabled={careerLoading}
                onClick={() => void startCareerRun(launchDifficulty, withGrounding)}
              >
                {careerLoading ? 'Entering Lobby...' : 'Enter Tailored Lobby'}
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
