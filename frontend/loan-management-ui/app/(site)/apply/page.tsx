"use client";

import Link from "next/link";

import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTenant } from "../layout";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { TENANT_SLUG } from "../../../lib/tenant";
import { getApiBaseUrl } from "../../../lib/apiBase";
import CameraCapture from "../../../components/CameraCapture";
import { getLoanRequirementProfile } from "../../../lib/loanRequirements";
import {
  calculateContractualSchedule,
  percentageCharge,
  safeRate,
} from "../../../lib/loanRepaymentCalculator";

type Step = 1 | 2 | 3 | 4;

function ApplyPageContent() {
  const searchParams = useSearchParams();
  const slug = TENANT_SLUG;
  const tenant = useTenant();
  const requestedProduct = searchParams.get("type")?.trim().toUpperCase();
  const initialProduct = tenant?.services.find((product) =>
    requestedProduct && (product.loanType?.toUpperCase() === requestedProduct || product.title.toUpperCase() === requestedProduct)
  ) ?? tenant?.services[0];

  const [step, setStep] = useState<Step>(1);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [docsComplete, setDocsComplete] = useState(false);
  const [reuseExistingDocuments, setReuseExistingDocuments] = useState(false);
  const [reuseChallengeId, setReuseChallengeId] = useState("");
  const [reuseOtp, setReuseOtp] = useState("");
  const [reuseProof, setReuseProof] = useState("");
  const [reuseVerificationBusy, setReuseVerificationBusy] = useState(false);
  const [reuseVerificationMessage, setReuseVerificationMessage] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [collateralExpertise, setCollateralExpertise] = useState<File | null>(
    null,
  );
  const [extraEvidence, setExtraEvidence] = useState<File[]>([]);
  const [applicationDocuments, setApplicationDocuments] = useState<
    Record<string, File | null>
  >({
    NATIONAL_ID: null,
    BANK_STATEMENT: null,
    MARRIAGE_CERTIFICATE: null,
    SINGLE_CERTIFICATE: null,
    SELFIE: null,
    PAYSLIP: null,
    BUSINESS_REGISTRATION: null,
  });

  const idempotencyKeyRef = useRef<string | null>(null);

  const [form, setForm] = useState({
    // Personal
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    nationalId: "",
    dateOfBirth: "",
    gender: "",
    maritalStatus: "",
    singleCertificateNumber: "",
    spouseFullName: "",
    spouseNationalId: "",
    spousePhone: "",
    spouseConsent: false,
    nationality: "Rwandan",
    placeOfBirth: "",

    // Address
    address: "",
    city: "",
    province: "",
    district: "",
    sector: "",
    cell: "",
    village: "",
    country: "Rwanda",

    // Employment
    employmentType: "EMPLOYED",
    employerName: "",
    jobTitle: "",
    natureOfBusiness: "",
    employmentTypeOther: "",
    monthlyIncome: "",
    monthlyExpenses: "",

    // Loan
    loanType: initialProduct?.title || "Personal Loan",
    amount: "",
    durationMonths: "1",
    purpose: "",
    collateral: "",
    collateralType: "NONE",
    collateralValue: "",

    // Declaration
    acceptedTerms: false,
  });

  const online = useOnlineStatus();

  if (!tenant) return null;

  const selectedService = tenant.services?.find(
    (s) => s.title === form.loanType || s.loanType === form.loanType,
  );
  const minimumLoanAmount = Number(selectedService?.minAmount ?? 1000000);
  const requirementProfile = getLoanRequirementProfile(
    selectedService?.loanType || form.loanType,
  );
  const configuredMaximum = selectedService?.maxAmount ?? null;
  const maximumLoanAmount =
    configuredMaximum === null ||
    configuredMaximum === undefined ||
    configuredMaximum === ""
      ? null
      : Number(configuredMaximum);
  const minimumTermMonths = Number(selectedService?.minTermMonths ?? 1);
  const maximumTermMonths = Number(selectedService?.maxTermMonths ?? 6);

  const primary = tenant.primaryColor;
  const accent = tenant.accentColor;

  // ============================================================
  // GENERIC FORM SETTER
  // ============================================================

  const set =
    (k: string) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => {
      const target = e.target as HTMLInputElement;

      setForm((f) => ({
        ...f,
        [k]: target.type === "checkbox" ? target.checked : target.value,
      }));
    };

  // ============================================================
  // NATIONAL ID VALIDATION
  // Rwanda national IDs are exactly 16 digits.
  // ============================================================

  const NATIONAL_ID_REGEX = /^\d{16}$/;

  const isNationalIdValid = (value: string) => {
    return NATIONAL_ID_REGEX.test(value);
  };

  const setNationalId =
    (k: "nationalId" | "spouseNationalId") =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 16);

      setForm((f) => ({
        ...f,
        [k]: digitsOnly,
      }));
    };

  // ============================================================
  // PHONE VALIDATION
  // ============================================================

  const PHONE_REGEX = /^0\d{9}$/;

  const isPhoneValid = (value: string) => {
    return PHONE_REGEX.test(value);
  };

  const setPhone =
    (k: "phone" | "spousePhone") =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value.replace(/\D/g, "").slice(0, 10);

      setForm((f) => ({
        ...f,
        [k]: value,
      }));
    };

  // ============================================================
  // AGE / DATE OF BIRTH VALIDATION
  // ============================================================

  const getMaximumDateOfBirth = (): string => {
    const today = new Date();

    const maximumDob = new Date(
      today.getFullYear() - 18,
      today.getMonth(),
      today.getDate(),
    );

    const year = maximumDob.getFullYear();

    const month = String(maximumDob.getMonth() + 1).padStart(2, "0");

    const day = String(maximumDob.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  };

  /**
   * Checks whether the applicant is at least 18 years old.
   *
   * The birthday itself counts.
   *
   * Example:
   *
   * Today: 2026-08-11
   * DOB:   2008-08-11
   * Age:   18 -> VALID
   *
   * DOB:   2008-08-12
   * Age:   17 -> INVALID
   */
  const isAtLeast18 = (dateOfBirth: string): boolean => {
    if (!dateOfBirth) {
      return false;
    }

    const today = new Date();

    const dob = new Date(`${dateOfBirth}T00:00:00`);

    if (Number.isNaN(dob.getTime())) {
      return false;
    }

    // Prevent future DOBs.
    if (dob > today) {
      return false;
    }

    let age = today.getFullYear() - dob.getFullYear();

    const monthDifference = today.getMonth() - dob.getMonth();

    if (
      monthDifference < 0 ||
      (monthDifference === 0 && today.getDate() < dob.getDate())
    ) {
      age--;
    }

    return age >= 18;
  };

  const maximumDateOfBirth = getMaximumDateOfBirth();
  const employment = form.employmentType
    .trim()
    .toUpperCase()
    .replace(/[ -]/g, "_");

  // ============================================================
  // SUBMIT APPLICATION
  // ============================================================

  const handleSubmit = async () => {
    setSaving(true);
    setError("");

    if (!form.dateOfBirth) {
      setError("Date of birth is required.");
      setSaving(false);
      return;
    }
    if (!isAtLeast18(form.dateOfBirth)) {
      setError(
        "The applicant must be at least 18 years old to apply for a loan.",
      );
      setSaving(false);
      return;
    }

    if (
      form.collateralType !== "NONE" &&
      (!form.collateral.trim() ||
        !Number.isFinite(Number(form.collateralValue)) ||
        Number(form.collateralValue) <= 0)
    ) {
      setError(
        "Collateral description and a positive valuation are required when collateral is selected.",
      );
      setSaving(false);
      setStep(3);
      return;
    }
    if (form.collateralType === "IMMOVABLE" && !collateralExpertise) {
      setError(
        "An expertise / valuation report is mandatory for immovable collateral.",
      );
      setSaving(false);
      setStep(3);
      return;
    }
    const supportFiles = [
      ...(collateralExpertise ? [collateralExpertise] : []),
      ...extraEvidence,
    ];
    if (
      supportFiles.reduce((total, file) => total + file.size, 0) >
        24 * 1024 * 1024 ||
      extraEvidence.length > 9 ||
      supportFiles.some(
        (file) =>
          file.size <= 0 ||
          file.size > 8 * 1024 * 1024 ||
          ![
            "application/pdf",
            "image/jpeg",
            "image/png",
            "image/webp",
          ].includes(file.type),
      )
    ) {
      setError(
        "Maximum nine other files, up to 8 MB each (PDF, JPG, PNG or WEBP).",
      );
      setSaving(false);
      setStep(3);
      return;
    }
    const nationality = form.nationality.trim() || "Rwandan";

    const crbRequiredFields: Array<[string, string]> = [
      ["Place of birth", form.placeOfBirth],
      ["Physical address", form.address],
      ["Province", form.province],
      ["District", form.district],
      ["Sector", form.sector],
      ["Cell", form.cell],
      ["Village", form.village],
      ["Country", form.country],
    ];

    const missingCrbField = crbRequiredFields.find(
      ([, value]) => !value.trim(),
    );

    if (missingCrbField) {
      setError(
        `${missingCrbField[0]} is required for the borrower profile and credit-bureau reporting.`,
      );
      setSaving(false);
      setStep(1);
      return;
    }

    const mandatoryDocumentTypes = [
      "NATIONAL_ID",
      "BANK_STATEMENT",
      form.maritalStatus === "Married"
        ? "MARRIAGE_CERTIFICATE"
        : "SINGLE_CERTIFICATE",
      "SELFIE",
    ];
    if (
      ["EMPLOYEE", "EMPLOYED", "PERMANENT", "CONTRACT", "SALARIED"].includes(
        employment,
      )
    ) {
      mandatoryDocumentTypes.push("PAYSLIP");
    } else if (
      [
        "SELF_EMPLOYED",
        "SELFEMPLOYED",
        "BUSINESS",
        "BUSINESS_OWNER",
        "COMPANY",
        "COMPANY_OWNER",
      ].includes(employment)
    ) {
      mandatoryDocumentTypes.push("BUSINESS_REGISTRATION");
    }

    const missing = mandatoryDocumentTypes.filter((type) => {
      const file = applicationDocuments[type];
      return !file || file.size <= 0;
    });
    if (missing.length && reuseExistingDocuments && !reuseProof) {
      setError(
        "To reuse existing documents, verify the code sent to your registered email first.",
      );
      setSaving(false);
      setStep(4);
      return;
    }
    if (missing.length && !reuseExistingDocuments) {
      setError(
        `Please upload all mandatory documents before submitting: ${missing.map((d) => d.replace(/_/g, " ")).join(", ")}.`,
      );
      setSaving(false);
      setStep(4);
      return;
    }
    // The server independently matches phone + National ID to the same borrower,
    // then checks freshness, verification status and file contents. This checkbox
    // never authorizes access to documents or bypasses server-side validation.

    if (!online) {
      setError(
        "You must be online to submit the application and validate existing documents.",
      );
      setSaving(false);
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    const idempotencyKey = idempotencyKeyRef.current;

    let responseStatus: number | null = null;
    try {
      const API_BASE = getApiBaseUrl();
      const multipart = new FormData();
      multipart.append(
        "application",
        JSON.stringify({
          ...form,
          collateral: form.collateralType === "NONE" ? "" : form.collateral,
          collateralValue:
            form.collateralType === "NONE" ? "" : form.collateralValue,
          nationality,
          tenantSlug: slug,
          ...(reuseExistingDocuments && reuseProof ? { reuseProof } : {}),
        }),
      );

      if (collateralExpertise)
        multipart.append("collateralExpertiseDocument", collateralExpertise);
      extraEvidence.forEach((file) =>
        multipart.append("otherSupportingDocuments", file),
      );
      const documentPartNames: Record<string, string> = {
        NATIONAL_ID: "nationalId",
        BANK_STATEMENT: "bankStatement",
        MARRIAGE_CERTIFICATE: "marriageCertificate",
        SINGLE_CERTIFICATE: "singleCertificate",
        SELFIE: "selfie",
        PAYSLIP: "payslip",
        BUSINESS_REGISTRATION: "businessRegistration",
      };
      for (const type of mandatoryDocumentTypes) {
        const file = applicationDocuments[type];
        if (file) multipart.append(documentPartNames[type], file, file.name);
      }

      const res = await fetch(`${API_BASE}/public/loan-application`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: multipart,
      });
      responseStatus = res.status;
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(
          json.error ||
            json.message ||
            "Could not submit your application. Please try again.",
        );
      }

      setReference(json.data?.reference || "");
      setDocsComplete(true);
      setSubmitted(true);
      idempotencyKeyRef.current = null;
    } catch (e: any) {
      // Server-side validation failed and no loan was accepted. A corrected
      // retry needs a fresh idempotency key; preserve the key for network errors.
      if (
        responseStatus !== null &&
        responseStatus >= 400 &&
        responseStatus < 500
      ) {
        idempotencyKeyRef.current = null;
      }
      if (responseStatus === 413) {
        setError(
          "One or more documents are too large. Each document must be 8MB or less.",
        );
      } else {
        setError(
          e?.message ||
            "Something went wrong. Please check your documents and try again.",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const requestReuseCode = async () => {
    if (!isPhoneValid(form.phone) || !isNationalIdValid(form.nationalId)) {
      setReuseVerificationMessage(
        "Enter your registered phone number and National ID first.",
      );
      return;
    }
    setReuseVerificationBusy(true);
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/public/borrower/document-reuse/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantSlug: slug,
            phone: form.phone,
            nationalId: form.nationalId,
          }),
        },
      );
      const json = await response.json();
      if (!response.ok || json.success === false || !json.data?.challengeId) {
        throw new Error(json.message || "Could not request verification code.");
      }
      setReuseChallengeId(json.data.challengeId);
      setReuseProof("");
      setReuseVerificationMessage(
        "If your details match our records, a verification code was emailed to the address on file.",
      );
    } catch (err: any) {
      setReuseVerificationMessage(err?.message || "Unable to request a code.");
    } finally {
      setReuseVerificationBusy(false);
    }
  };

  const verifyReuseCode = async () => {
    setReuseVerificationBusy(true);
    try {
      const response = await fetch(
        `${getApiBaseUrl()}/public/borrower/document-reuse/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challengeId: reuseChallengeId,
            otp: reuseOtp,
          }),
        },
      );
      const json = await response.json();
      if (!response.ok || json.success === false || !json.data?.proof) {
        throw new Error(json.message || "Invalid or expired code.");
      }
      setReuseProof(json.data.proof);
      setReuseVerificationMessage(
        "Your identity was confirmed. Valid existing documents can be reused.",
      );
    } catch (err: any) {
      setReuseProof("");
      setReuseVerificationMessage(err?.message || "Invalid verification code.");
    } finally {
      setReuseVerificationBusy(false);
    }
  };

  // ============================================================
  // STEPS
  // ============================================================

  const steps = [
    {
      n: 1,
      label: "Personal Info",
    },
    {
      n: 2,
      label: "Employment",
    },
    {
      n: 3,
      label: "Loan Details",
    },
    {
      n: 4,
      label: "Confirm",
    },
  ];

  // ============================================================
  // SUBMITTED SCREEN
  // ============================================================

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-20">
        <div className="max-w-xl w-full text-center">
          <div
            className="w-24 h-24 rounded-full flex items-center justify-center text-5xl mx-auto mb-6 shadow-xl"
            style={{ backgroundColor: primary + "10" }}
          >
            🎉
          </div>
          <h2 className="text-3xl font-extrabold text-gray-900 mb-4">
            Application Submitted Successfully
          </h2>
          <p className="text-gray-600 mb-6 text-lg">
            Thank you <strong>{form.firstName}</strong>. Your application and
            all mandatory documents have been received. We will review
            everything and contact you within <strong>24–48 hours</strong>.
          </p>
          <div className="bg-gray-50 rounded-2xl p-6 text-left space-y-3 text-sm mb-8">
            <div className="flex justify-between">
              <span className="text-gray-500">Application Reference</span>
              <code className="font-bold">{reference || "—"}</code>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Loan Type</span>
              <span className="font-bold">{form.loanType}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Amount Requested</span>
              <span className="font-bold">
                {tenant.currency} {Number(form.amount).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Contact</span>
              <span className="font-bold">{form.phone}</span>
            </div>
          </div>
          <a
            href="/track"
            className="inline-block px-6 py-2.5 rounded-md text-sm font-bold text-white shadow-sm hover:opacity-90"
            style={{ backgroundColor: primary }}
          >
            Track Your Application →
          </a>
        </div>
      </div>
    );
  }

  // ============================================================
  // MAIN APPLICATION
  // ============================================================

  return (
    <div>
      {/* HEADER */}

      <section
        className="py-12 text-white text-center"
        style={{
          background: `linear-gradient(135deg, ${primary}, #0a4a2b)`,
        }}
      >
        <h1 className="text-3xl md:text-4xl font-extrabold mb-2">
          Loan Application
        </h1>

        <p className="text-white/70">
          Complete the form below — takes less than 5 minutes
        </p>
        <Link href="/help" className="mt-3 inline-block text-sm font-semibold text-white underline underline-offset-4">Get help with applying</Link>
      </section>

      <div className="max-w-5xl mx-auto px-4 py-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p
            className="text-xs font-black uppercase tracking-wider"
            style={{ color: accent }}
          >
            Before you apply
          </p>
          <h2 className="mt-2 text-xl font-black text-slate-900">
            Requirements for{" "}
            {selectedService?.title || form.loanType || "your loan"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Minimum loan amount:{" "}
            <strong>
              {tenant.currency}{" "}
              {minimumLoanAmount.toLocaleString("en-RW", {
                maximumFractionDigits: 0,
              })}
            </strong>
            . Review the requirements for your selected product before
            completing the form.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {[
              { title: "Eligibility", items: requirementProfile.eligibility },
              {
                title: "Documents to prepare",
                items: requirementProfile.requiredDocuments,
              },
              {
                title: "Possible extra evidence",
                items: requirementProfile.additionalEvidence,
              },
            ].map((group) => (
              <div key={group.title} className="rounded-xl bg-slate-50 p-4">
                <h3 className="text-xs font-black uppercase tracking-wide text-slate-700">
                  {group.title}
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-5 text-slate-600">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            The form will identify mandatory uploads based on your employment
            and marital status. Additional evidence may be requested during
            assessment; meeting the requirements does not guarantee approval.
          </p>
        </section>
      </div>

      <div className="max-w-2xl mx-auto px-4 pb-12">
        {/* PROGRESS */}

        <div className="flex items-center justify-center gap-0 mb-10">
          {steps.map((s, i) => (
            <div key={s.n} className="flex items-center">
              <div className="flex flex-col items-center">
                <div
                  className={`
                    w-10 h-10 rounded-full
                    flex items-center justify-center
                    font-bold text-sm transition-all
                    ${
                      step > s.n
                        ? "text-white"
                        : step === s.n
                          ? "text-white ring-4 ring-offset-2"
                          : "bg-gray-100 text-gray-400"
                    }
                  `}
                  style={
                    step >= s.n
                      ? {
                          backgroundColor: primary,
                          boxShadow: `0 0 0 4px ${primary}40`,
                        }
                      : undefined
                  }
                >
                  {step > s.n ? "✓" : s.n}
                </div>

                <div
                  className={`
                    text-xs mt-1 font-semibold
                    hidden md:block
                    ${step === s.n ? "text-gray-900" : "text-gray-400"}
                  `}
                >
                  {s.label}
                </div>
              </div>

              {i < steps.length - 1 && (
                <div
                  className="w-12 h-0.5 mb-4 transition-all"
                  style={{
                    backgroundColor: step > s.n ? primary : "#E5E7EB",
                  }}
                />
              )}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-8">
          {/* ================================================== */}
          {/* STEP 1 — PERSONAL INFORMATION */}
          {/* ================================================== */}

          {step === 1 && (
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 mb-6">
                Personal Information
              </h2>

              <div className="grid grid-cols-2 gap-4">
                <Field label="First Name" required>
                  <input
                    required
                    className={inp}
                    value={form.firstName}
                    onChange={set("firstName")}
                  />
                </Field>

                <Field label="Last Name" required>
                  <input
                    required
                    className={inp}
                    value={form.lastName}
                    onChange={set("lastName")}
                  />
                </Field>

                <Field label="Email Address">
                  <input
                    type="email"
                    className={inp}
                    value={form.email}
                    onChange={set("email")}
                  />
                </Field>

                <Field
                  label="Phone Number"
                  required
                  hint={
                    form.phone && !isPhoneValid(form.phone)
                      ? undefined
                      : "Enter 10 digits starting with 0, e.g. 0788123456"
                  }
                >
                  <input
                    required
                    inputMode="tel"
                    className={inp}
                    placeholder="0788 123 456"
                    value={form.phone}
                    onChange={setPhone("phone")}
                  />

                  {form.phone && !isPhoneValid(form.phone) && (
                    <p className="text-xs mt-1 text-red-600 font-semibold">
                      Enter exactly 10 digits starting with 0 (e.g. 0788123456)
                    </p>
                  )}
                </Field>

                <Field
                  label="National ID"
                  required
                  hint={
                    form.nationalId && !isNationalIdValid(form.nationalId)
                      ? undefined
                      : "16 digits, numbers only"
                  }
                >
                  <input
                    required
                    inputMode="numeric"
                    maxLength={16}
                    className={inp}
                    value={form.nationalId}
                    onChange={setNationalId("nationalId")}
                  />

                  {form.nationalId && !isNationalIdValid(form.nationalId) && (
                    <p className="text-xs mt-1 text-red-600 font-semibold">
                      National ID must be exactly 16 digits
                    </p>
                  )}
                </Field>

                {/* ================================================= */}
                {/* DATE OF BIRTH — 18+ AGE RESTRICTION */}
                {/* ================================================= */}

                <Field
                  label="Date of Birth"
                  required
                  hint="You must be at least 18 years old to apply for a loan."
                >
                  <input
                    required
                    type="date"
                    max={maximumDateOfBirth}
                    className={inp}
                    value={form.dateOfBirth}
                    onChange={set("dateOfBirth")}
                  />

                  {form.dateOfBirth && !isAtLeast18(form.dateOfBirth) && (
                    <p className="text-xs mt-1 text-red-600 font-semibold">
                      You must be at least 18 years old to apply for a loan.
                    </p>
                  )}
                </Field>

                <Field label="Gender">
                  <select
                    className={inp}
                    value={form.gender}
                    onChange={set("gender")}
                  >
                    <option value="">Select…</option>

                    {["Male", "Female", "Other"].map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Nationality" required>
                  <input
                    required
                    className={inp}
                    value={form.nationality || "Rwandan"}
                    onChange={set("nationality")}
                    placeholder="Rwandan"
                  />
                </Field>

                <Field label="Place of Birth" required>
                  <input
                    required
                    className={inp}
                    value={form.placeOfBirth}
                    onChange={set("placeOfBirth")}
                    placeholder="City / District / Country"
                  />
                </Field>

                <Field label="Marital Status">
                  <select
                    className={inp}
                    value={form.maritalStatus}
                    onChange={set("maritalStatus")}
                  >
                    <option value="">Select…</option>

                    {["Single", "Married", "Divorced", "Widowed"].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </Field>

                {form.maritalStatus === "Single" && (
                  <Field
                    label="Single Status Certificate Number"
                    required
                    hint="Issued by your Sector/Cell office (Icyemezo cy'ubudashyingiwe)"
                  >
                    <input
                      required
                      className={inp}
                      value={form.singleCertificateNumber}
                      onChange={set("singleCertificateNumber")}
                      placeholder="Certificate reference number"
                    />
                  </Field>
                )}

                {form.maritalStatus === "Married" && (
                  <>
                    <Field label="Spouse Full Name" required>
                      <input
                        required
                        className={inp}
                        value={form.spouseFullName}
                        onChange={set("spouseFullName")}
                      />
                    </Field>

                    <Field label="Spouse National ID">
                      <input
                        inputMode="numeric"
                        maxLength={16}
                        className={inp}
                        value={form.spouseNationalId}
                        onChange={setNationalId("spouseNationalId")}
                      />

                      {form.spouseNationalId &&
                        !isNationalIdValid(form.spouseNationalId) && (
                          <p className="text-xs mt-1 text-red-600 font-semibold">
                            Must be exactly 16 digits
                          </p>
                        )}
                    </Field>

                    <Field label="Spouse Phone">
                      <input
                        inputMode="tel"
                        className={inp}
                        placeholder="0788 123 456"
                        value={form.spousePhone}
                        onChange={setPhone("spousePhone")}
                      />

                      {form.spousePhone && !isPhoneValid(form.spousePhone) && (
                        <p className="text-xs mt-1 text-red-600 font-semibold">
                          Enter exactly 10 digits starting with 0
                        </p>
                      )}
                    </Field>

                    <div className="sm:col-span-2">
                      <label className="flex items-start gap-2.5 text-sm text-gray-600 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={form.spouseConsent}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              spouseConsent: e.target.checked,
                            }))
                          }
                        />
                        My spouse consents to this loan application and any use
                        of jointly-owned property as collateral.
                      </label>
                    </div>
                  </>
                )}
              </div>

              <Field label="Home Address" required>
                <input
                  required
                  className={inp}
                  placeholder="Street, Sector"
                  value={form.address}
                  onChange={set("address")}
                />
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="City/District" required>
                  <input
                    required
                    className={inp}
                    value={form.city}
                    onChange={set("city")}
                  />
                </Field>

                <Field label="Province" required>
                  <select
                    required
                    className={inp}
                    value={form.province}
                    onChange={set("province")}
                  >
                    <option value="">Select…</option>

                    {[
                      "Kigali",
                      "Northern",
                      "Southern",
                      "Eastern",
                      "Western",
                    ].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="District" required>
                  <input
                    required
                    className={inp}
                    value={form.district}
                    onChange={set("district")}
                    placeholder="e.g. Gasabo"
                  />
                </Field>

                <Field label="Sector" required>
                  <input
                    required
                    className={inp}
                    value={form.sector}
                    onChange={set("sector")}
                    placeholder="e.g. Remera"
                  />
                </Field>

                <Field label="Cell" required>
                  <input
                    required
                    className={inp}
                    value={form.cell}
                    onChange={set("cell")}
                    placeholder="e.g. Rukiri"
                  />
                </Field>

                <Field label="Village" required>
                  <input
                    required
                    maxLength={255}
                    className={inp}
                    value={form.village}
                    onChange={set("village")}
                    placeholder="Village name"
                  />
                </Field>

                <Field label="Country" required>
                  <input
                    required
                    className={inp}
                    value={form.country}
                    onChange={set("country")}
                    placeholder="Rwanda"
                  />
                </Field>
              </div>
            </div>
          )}

          {/* ================================================== */}
          {/* STEP 2 — EMPLOYMENT */}
          {/* ================================================== */}

          {step === 2 && (
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 mb-6">
                Employment & Financial Info
              </h2>

              <Field label="Employment Type" required>
                <select
                  required
                  className={inp}
                  value={form.employmentType}
                  onChange={set("employmentType")}
                >
                  {[
                    "EMPLOYED",
                    "SELF_EMPLOYED",
                    "BUSINESS_OWNER",
                    "FARMER",
                    "RETIRED",
                    "OTHER",
                  ].map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/\_/g, " ")}
                    </option>
                  ))}
                </select>
              </Field>

              {form.employmentType === "OTHER" && (
                <Field label="Please Specify" required>
                  <input
                    required
                    className={inp}
                    placeholder="Describe your employment situation"
                    value={form.employmentTypeOther}
                    onChange={set("employmentTypeOther")}
                  />
                </Field>
              )}

              {form.employmentType === "BUSINESS_OWNER" && (
                <Field label="Nature of Business" required>
                  <input
                    required
                    className={inp}
                    placeholder="e.g. Retail shop, restaurant, transport"
                    value={form.natureOfBusiness}
                    onChange={set("natureOfBusiness")}
                  />
                </Field>
              )}

              <div className="grid grid-cols-2 gap-4">
                {!["SELF_EMPLOYED", "FARMER"].includes(form.employmentType) && (
                  <>
                    <Field label="Employer / Business Name">
                      <input
                        className={inp}
                        value={form.employerName}
                        onChange={set("employerName")}
                      />
                    </Field>

                    <Field label="Job Title / Occupation">
                      <input
                        className={inp}
                        value={form.jobTitle}
                        onChange={set("jobTitle")}
                      />
                    </Field>
                  </>
                )}

                <Field label={`Monthly Income (${tenant.currency})`} required>
                  <input
                    required
                    type="number"
                    className={inp}
                    value={form.monthlyIncome}
                    onChange={set("monthlyIncome")}
                  />
                </Field>

                <Field label={`Monthly Expenses (${tenant.currency})`}>
                  <input
                    type="number"
                    className={inp}
                    value={form.monthlyExpenses}
                    onChange={set("monthlyExpenses")}
                  />
                </Field>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-700 mt-4">
                ℹ️ Your income and expense information helps us determine the
                best loan terms for you. All information is kept strictly
                confidential.
              </div>
            </div>
          )}

          {/* ================================================== */}
          {/* STEP 3 — LOAN DETAILS */}
          {/* ================================================== */}

          {step === 3 && (
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 mb-6">
                Loan Details
              </h2>

              <Field label="Loan Type" required>
                <select
                  required
                  className={inp}
                  value={form.loanType}
                  onChange={set("loanType")}
                >
                  {tenant.services?.map((s) => (
                    <option key={s.title} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label={`Amount Requested (${tenant.currency})`} required>
                  <input
                    required
                    type="number"
                    min={minimumLoanAmount}
                    className={inp}
                    value={form.amount}
                    onChange={set("amount")}
                  />

                  {(() => {
                    const svc = tenant.services?.find(
                      (s) => s.title === form.loanType,
                    );

                    if (!svc) {
                      return null;
                    }

                    const min = Number(svc.minAmount ?? 1000000);
                    const max =
                      svc.maxAmount === null ||
                      svc.maxAmount === undefined ||
                      svc.maxAmount === ""
                        ? null
                        : Number(svc.maxAmount);

                    const over =
                      form.amount && max !== null && Number(form.amount) > max;
                    const belowMinimum =
                      form.amount && Number(form.amount) < min;

                    return (
                      <p
                        className={`text-xs mt-1 ${
                          over ? "text-red-600 font-semibold" : "text-gray-400"
                        }`}
                      >
                        {over
                          ? `This exceeds the ${max!.toLocaleString()} ${tenant.currency} limit for ${form.loanType}`
                          : belowMinimum
                            ? `${form.loanType} minimum is ${min.toLocaleString()} ${tenant.currency}`
                            : max !== null
                              ? `${form.loanType}: ${min.toLocaleString()}–${max.toLocaleString()} ${tenant.currency}`
                              : `${form.loanType}: minimum ${min.toLocaleString()} ${tenant.currency}; no maximum configured`}
                      </p>
                    );
                  })()}
                </Field>

                <Field label="Repayment Period" required>
                  <select
                    required
                    className={inp}
                    value={form.durationMonths}
                    onChange={set("durationMonths")}
                  >
                    {Array.from(
                      {
                        length: Math.max(
                          1,
                          maximumTermMonths - minimumTermMonths + 1,
                        ),
                      },
                      (_, index) => minimumTermMonths + index,
                    ).map((m) => (
                      <option key={m} value={m}>
                        {m} month
                        {m > 1 ? "s" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="Purpose of Loan" required>
                <textarea
                  required
                  className={`${inp} min-h-[80px] resize-y`}
                  placeholder="Describe how you will use this loan…"
                  value={form.purpose}
                  onChange={set("purpose")}
                />
              </Field>

              <Field label="Collateral type">
                <select
                  className={inp}
                  value={form.collateralType}
                  onChange={(event) => {
                    setForm((previous) => ({
                      ...previous,
                      collateralType: event.target.value,
                    }));
                    setCollateralExpertise(null);
                    if (event.target.value === "NONE") {
                      setForm((previous) => ({
                        ...previous,
                        collateralType: "NONE",
                        collateral: "",
                        collateralValue: "",
                      }));
                    }
                  }}
                >
                  <option value="NONE">No collateral</option>
                  <option value="MOVABLE">
                    Movable — vehicle, machinery, equipment
                  </option>
                  <option value="IMMOVABLE">
                    Immovable — land, building, property
                  </option>
                </select>
              </Field>
              {form.collateralType !== "NONE" && (
                <Field
                  label={
                    form.collateralType === "IMMOVABLE"
                      ? "Expertise / valuation report (required)"
                      : "Expertise / valuation report (optional)"
                  }
                >
                  <input
                    type="file"
                    className={inp}
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={(event) =>
                      setCollateralExpertise(event.target.files?.[0] ?? null)
                    }
                  />
                </Field>
              )}
              <Field label="Other supporting documents (optional, up to 9)">
                <input
                  type="file"
                  className={inp}
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(event) =>
                    setExtraEvidence(Array.from(event.target.files ?? []))
                  }
                />
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="Collateral (if any)">
                  <input
                    className={inp}
                    placeholder="e.g. Land title, vehicle logbook"
                    value={form.collateral}
                    onChange={set("collateral")}
                  />
                </Field>

                <Field label={`Collateral Value (${tenant.currency})`}>
                  <input
                    type="number"
                    className={inp}
                    value={form.collateralValue}
                    onChange={set("collateralValue")}
                  />
                </Field>
              </div>

              {/* MINI LOAN SUMMARY */}

              {form.amount && (
                <div className="mt-4 bg-gray-50 rounded-2xl p-4 border border-gray-100">
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
                    Estimated Repayment
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-center text-sm">
                    {(() => {
                      const principal = Number(form.amount);
                      const months = Number(form.durationMonths);
                      const interestRate = safeRate(
                        selectedService?.interestRate ?? selectedService?.rate,
                        5,
                      );
                      const managementRate = safeRate(
                        selectedService?.managementFeeRate,
                        5,
                      );
                      const applicationRate = safeRate(
                        selectedService?.applicationFeeRate,
                        2,
                      );

                      const estimate = calculateContractualSchedule(
                        principal,
                        months,
                        interestRate,
                        managementRate,
                      );
                      const application = percentageCharge(
                        principal,
                        applicationRate,
                      );

                      return [
                        [
                          "First installment",
                          `${tenant.currency} ${estimate.firstInstallment.toLocaleString(
                            "en",
                            { maximumFractionDigits: 0 },
                          )}`,
                        ],
                        [
                          "Repayment total",
                          `${tenant.currency} ${estimate.total.toLocaleString(
                            "en",
                            { maximumFractionDigits: 0 },
                          )}`,
                        ],
                        [
                          "Application fee",
                          `${tenant.currency} ${application.toLocaleString(
                            "en",
                            { maximumFractionDigits: 0 },
                          )}`,
                        ],
                        ["Rate", `${interestRate}% / mo`],
                      ].map(([l, v]) => (
                        <div key={l}>
                          <div className="text-gray-400 text-[10px]">{l}</div>
                          <div
                            className="font-extrabold"
                            style={{ color: primary }}
                          >
                            {v}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================== */}
          {/* STEP 4 — DECLARATION */}
          {/* ================================================== */}

          {step === 4 && (
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 mb-6">
                Review & Declaration
              </h2>

              <div className="space-y-3 bg-gray-50 rounded-2xl p-6 mb-6 text-sm">
                {[
                  ["Name", `${form.firstName} ${form.lastName}`],
                  ["ID", form.nationalId],
                  ["Date of Birth", form.dateOfBirth],
                  ["Phone", form.phone],
                  ["Loan Type", form.loanType],
                  [
                    "Amount",
                    `${tenant.currency} ${Number(
                      form.amount,
                    ).toLocaleString()}`,
                  ],
                  ["Term", `${form.durationMonths} months`],
                  [
                    "Employment",
                    form.employmentType === "OTHER" && form.employmentTypeOther
                      ? `Other — ${form.employmentTypeOther}`
                      : form.employmentType.replace(/\_/g, " "),
                  ],
                  ...(form.employmentType === "BUSINESS_OWNER" &&
                  form.natureOfBusiness
                    ? [["Nature of Business", form.natureOfBusiness]]
                    : []),
                  [
                    "Income",
                    `${tenant.currency} ${Number(
                      form.monthlyIncome,
                    ).toLocaleString()}/mo`,
                  ],
                ].map(([l, v]) => (
                  <div
                    key={l}
                    className="flex justify-between border-b border-gray-200 last:border-0 pb-2 last:pb-0"
                  >
                    <span className="text-gray-500">{l}</span>

                    <span className="font-semibold text-gray-800">{v}</span>
                  </div>
                ))}
              </div>

              <div className="border border-amber-200 bg-amber-50 rounded-2xl p-5 mb-6">
                <h3 className="font-extrabold text-gray-900 mb-2">
                  Mandatory Documents
                </h3>
                <p className="text-sm text-amber-800 mb-4">
                  First-time borrowers upload all required documents. Returning
                  borrowers can reuse existing valid documents; only missing,
                  outdated or rejected documents need replacing.
                </p>
                <label className="flex items-start gap-3 rounded-xl border border-amber-300 bg-white p-3 mb-4 text-sm text-gray-800">
                  <input
                    type="checkbox"
                    checked={reuseExistingDocuments}
                    onChange={(event) =>
                      setReuseExistingDocuments(event.target.checked)
                    }
                    className="mt-1 h-4 w-4"
                  />
                  <span>
                    <strong>I am an existing borrower.</strong> Reuse my
                    documents already on file if they are still valid. I will
                    only upload documents that need to be updated. The lender
                    verifies my existing record before reusing any document.
                  </span>
                </label>
                {reuseExistingDocuments && (
                  <div className="rounded-xl border border-gray-200 bg-white p-4 mb-4 space-y-3">
                    <p className="text-sm font-semibold text-gray-900">
                      Verify your existing borrower account
                    </p>
                    <p className="text-xs text-gray-600">
                      For your security, we email a one-time code to your
                      address already on file. Your previously uploaded
                      documents are never displayed in this public form.
                    </p>
                    <button
                      type="button"
                      onClick={() => void requestReuseCode()}
                      disabled={reuseVerificationBusy}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold"
                    >
                      Send verification code
                    </button>
                    {reuseChallengeId && !reuseProof && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          aria-label="Existing borrower verification code"
                          value={reuseOtp}
                          onChange={(event) =>
                            setReuseOtp(
                              event.target.value.replace(/\D/g, "").slice(0, 6),
                            )
                          }
                          inputMode="numeric"
                          placeholder="6-digit code"
                          maxLength={6}
                          className="rounded-lg border border-gray-300 p-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => void verifyReuseCode()}
                          disabled={
                            reuseVerificationBusy || reuseOtp.length !== 6
                          }
                          className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold"
                        >
                          Confirm code
                        </button>
                      </div>
                    )}
                    {reuseVerificationMessage && (
                      <p role="status" className="text-xs text-gray-700">
                        {reuseVerificationMessage}
                      </p>
                    )}
                    {reuseProof && (
                      <p className="text-xs font-semibold text-green-700">
                        Verified ✓
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-3">
                  {[
                    ["NATIONAL_ID", "National ID"],
                    ["BANK_STATEMENT", "Bank Statement — last 3 months"],
                    [
                      form.maritalStatus === "Married"
                        ? "MARRIAGE_CERTIFICATE"
                        : "SINGLE_CERTIFICATE",
                      form.maritalStatus === "Married"
                        ? "Marriage Certificate"
                        : "Single Status Certificate",
                    ],
                    ["SELFIE", "Live Selfie"],
                    ...([
                      "EMPLOYEE",
                      "EMPLOYED",
                      "PERMANENT",
                      "CONTRACT",
                      "SALARIED",
                    ].includes(employment)
                      ? [["PAYSLIP", "Payslip"]]
                      : []),
                    ...([
                      "SELF_EMPLOYED",
                      "SELFEMPLOYED",
                      "BUSINESS",
                      "BUSINESS_OWNER",
                      "COMPANY",
                      "COMPANY_OWNER",
                    ].includes(employment)
                      ? [
                          [
                            "BUSINESS_REGISTRATION",
                            "Business Registration / Company Certificate",
                          ],
                        ]
                      : []),
                  ].map(([type, label]) => {
                    const key = type as string;
                    const file = applicationDocuments[key];
                    return (
                      <div
                        key={key}
                        className="bg-white border border-gray-200 rounded-xl p-3"
                      >
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <span className="text-sm font-bold text-gray-800">
                            {label} *
                          </span>
                          <span
                            className={`text-xs font-bold ${file ? "text-green-700" : "text-red-600"}`}
                          >
                            {file
                              ? "Selected ✓"
                              : reuseExistingDocuments
                                ? "Reused if valid"
                                : "Required"}
                          </span>
                        </div>
                        {key === "SELFIE" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setCameraOpen(true)}
                              className="w-full px-4 py-2.5 rounded-xl font-bold text-white"
                              style={{ backgroundColor: primary }}
                            >
                              {file ? "Retake Selfie" : "Take Selfie"}
                            </button>
                            {file && (
                              <p className="text-xs text-gray-500 mt-2 truncate">
                                {file.name}
                              </p>
                            )}
                          </>
                        ) : (
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,image/jpeg,image/png,application/pdf"
                            className="w-full text-sm"
                            onChange={(e) =>
                              setApplicationDocuments((current) => ({
                                ...current,
                                [key]: e.target.files?.[0] || null,
                              }))
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 mb-4">
                  {error}
                </div>
              )}

              <label className="flex items-start gap-3 cursor-pointer mb-6">
                <input
                  type="checkbox"
                  checked={form.acceptedTerms}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      acceptedTerms: e.target.checked,
                    }))
                  }
                  className="mt-1 w-4 h-4 rounded"
                  style={{
                    accentColor: primary,
                  }}
                />

                <span className="text-sm text-gray-700">
                  I confirm that all information provided is true and accurate.
                  I authorize {tenant.name} to verify my information and contact
                  me regarding this application. I agree to the{" "}
                  <a
                    href="/terms" target="_blank" rel="noopener noreferrer"
                    className="font-semibold underline ml-1"
                    style={{
                      color: primary,
                    }}
                  >
                    Terms &amp; Conditions
                  </a>
                  .
                </span>
              </label>
            </div>
          )}

          {/* ================================================== */}
          {/* NAVIGATION */}
          {/* ================================================== */}

          <div className="flex justify-between mt-8 pt-6 border-t border-gray-100">
            {step > 1 ? (
              <button
                onClick={() => setStep((s) => (s - 1) as Step)}
                className="px-6 py-2.5 rounded-xl font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50 transition"
              >
                ← Back
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                onClick={() => setStep((s) => (s + 1) as Step)}
                disabled={
                  // ------------------------------------------
                  // STEP 1
                  // ------------------------------------------

                  (step === 1 && !form.dateOfBirth) ||
                  (step === 1 && !isAtLeast18(form.dateOfBirth)) ||
                  (step === 1 && !isNationalIdValid(form.nationalId)) ||
                  (step === 1 && !isPhoneValid(form.phone)) ||
                  (step === 1 &&
                    form.maritalStatus === "Single" &&
                    !form.singleCertificateNumber) ||
                  (step === 1 &&
                    form.maritalStatus === "Married" &&
                    !form.spouseFullName) ||
                  (step === 1 &&
                    form.maritalStatus === "Married" &&
                    !!form.spouseNationalId &&
                    !isNationalIdValid(form.spouseNationalId)) ||
                  (step === 1 &&
                    form.maritalStatus === "Married" &&
                    !!form.spousePhone &&
                    !isPhoneValid(form.spousePhone)) ||
                  // ------------------------------------------
                  // STEP 2
                  // ------------------------------------------

                  (step === 2 &&
                    form.employmentType === "OTHER" &&
                    !form.employmentTypeOther) ||
                  (step === 2 &&
                    form.employmentType === "BUSINESS_OWNER" &&
                    !form.natureOfBusiness) ||
                  // ------------------------------------------
                  // STEP 3
                  // ------------------------------------------

                  (step === 3 &&
                    (() => {
                      const svc = tenant.services?.find(
                        (s) =>
                          s.title === form.loanType ||
                          s.loanType === form.loanType,
                      );

                      if (!svc) return true;

                      return (
                        Number(form.amount) <
                          Number(svc.minAmount ?? 1000000) ||
                        (svc.maxAmount !== null &&
                          svc.maxAmount !== undefined &&
                          svc.maxAmount !== "" &&
                          Number(form.amount) > Number(svc.maxAmount))
                      );
                    })())
                }
                className="px-8 py-2.5 rounded-xl font-bold text-white transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: primary,
                }}
              >
                Continue →
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={
                  !form.acceptedTerms ||
                  saving ||
                  !form.dateOfBirth ||
                  !isAtLeast18(form.dateOfBirth)
                }
                className="px-10 py-3 rounded-xl font-bold text-white transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                style={{
                  backgroundColor: accent,
                }}
              >
                {saving && (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}

                {saving ? "Submitting…" : "Submit Application ✓"}
              </button>
            )}
          </div>
        </div>
      </div>
      {cameraOpen && (
        <CameraCapture
          primary={primary}
          onClose={() => setCameraOpen(false)}
          onCapture={(file) => {
            setApplicationDocuments((current) => ({
              ...current,
              SELFIE: file,
            }));
            setCameraOpen(false);
          }}
        />
      )}
    </div>
  );
}

// ============================================================
// INPUT STYLING
// ============================================================

const inp =
  "w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-colors mt-1.5";

// ============================================================
// FIELD COMPONENT
// ============================================================

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
        {label}

        {required && <span className="text-red-500 ml-1">*</span>}
      </label>

      {children}

      {hint && (
        <p className="text-xs text-gray-400 mt-1 normal-case font-normal">
          {hint}
        </p>
      )}
    </div>
  );
}

export default function ApplyPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[60vh] bg-white flex items-center justify-center px-6">
          <div className="text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900" />
            <p className="mt-4 text-sm text-slate-500">
              Loading application form…
            </p>
          </div>
        </main>
      }
    >
      <ApplyPageContent />
    </Suspense>
  );
}
