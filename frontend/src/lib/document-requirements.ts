import type { BusinessType, MerchantProfile } from "./profile";

export type DocumentType =
  | "NATIONAL_ID_FRONT"
  | "NATIONAL_ID_BACK"
  | "BUSINESS_REGISTRATION"
  | "TAX_CERTIFICATE"
  | "PROOF_OF_ADDRESS"
  | "DIRECTOR_ID";

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  NATIONAL_ID_FRONT: "National ID (front)",
  NATIONAL_ID_BACK: "National ID (back)",
  BUSINESS_REGISTRATION: "Business registration",
  TAX_CERTIFICATE: "Tax certificate",
  PROOF_OF_ADDRESS: "Proof of address",
  DIRECTOR_ID: "Director ID",
};

export type DocumentRequirementState =
  | "uploaded"
  | "missing"
  | "rejected"
  | "expired";

export type DocumentRequirementCheck = {
  type: DocumentType;
  label: string;
  state: DocumentRequirementState;
  document: MerchantProfile["documents"][number] | null;
};

// Mirrors the backend policy in backend/src/merchants/document-requirements.ts.
// Keep in sync until the backend exposes these requirements over the API.
const DOCUMENT_REQUIREMENTS: Record<
  BusinessType,
  { required: DocumentType[]; optional: DocumentType[] }
> = {
  INDIVIDUAL: {
    required: ["NATIONAL_ID_FRONT", "NATIONAL_ID_BACK"],
    optional: ["TAX_CERTIFICATE", "PROOF_OF_ADDRESS"],
  },
  SOLE_TRADER: {
    required: ["NATIONAL_ID_FRONT", "NATIONAL_ID_BACK"],
    optional: ["BUSINESS_REGISTRATION", "TAX_CERTIFICATE", "PROOF_OF_ADDRESS"],
  },
  PARTNERSHIP: {
    required: ["NATIONAL_ID_FRONT", "NATIONAL_ID_BACK", "BUSINESS_REGISTRATION"],
    optional: ["TAX_CERTIFICATE", "PROOF_OF_ADDRESS", "DIRECTOR_ID"],
  },
  LIMITED_COMPANY: {
    required: [
      "NATIONAL_ID_FRONT",
      "NATIONAL_ID_BACK",
      "BUSINESS_REGISTRATION",
      "TAX_CERTIFICATE",
      "DIRECTOR_ID",
    ],
    optional: ["PROOF_OF_ADDRESS"],
  },
  NGO: {
    required: [
      "NATIONAL_ID_FRONT",
      "NATIONAL_ID_BACK",
      "BUSINESS_REGISTRATION",
      "DIRECTOR_ID",
    ],
    optional: ["TAX_CERTIFICATE", "PROOF_OF_ADDRESS"],
  },
};

export function getDocumentRequirements(businessType: BusinessType): {
  required: DocumentType[];
  optional: DocumentType[];
} {
  const requirements = DOCUMENT_REQUIREMENTS[businessType];
  return {
    required: [...requirements.required],
    optional: [...requirements.optional],
  };
}

function isCurrentDocument(
  document: MerchantProfile["documents"][number],
): boolean {
  return !document.supersededAt && !document.supersededByDocumentId;
}

function isExpired(document: MerchantProfile["documents"][number], now: Date) {
  return Boolean(
    document.expiresAt && new Date(document.expiresAt).getTime() <= now.getTime(),
  );
}

/**
 * Mirrors the backend submit validation: a document counts when it is the
 * current version for its type, is not rejected/expired, and has not passed
 * its expiry date. Pending documents count for submission.
 */
export function getRequiredDocumentChecklist(
  profile: Pick<MerchantProfile, "businessType" | "documents">,
  now = new Date(),
): DocumentRequirementCheck[] {
  if (!profile.businessType) return [];

  const { required } = getDocumentRequirements(profile.businessType);
  const currentDocuments = profile.documents.filter(isCurrentDocument);

  return required.map((type) => {
    const candidates = currentDocuments
      .filter((document) => document.type === type)
      .sort(
        (a, b) =>
          new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime(),
      );

    const valid = candidates.find(
      (document) =>
        document.status !== "REJECTED" &&
        document.status !== "EXPIRED" &&
        !isExpired(document, now),
    );

    if (valid) {
      return { type, label: DOCUMENT_LABELS[type], state: "uploaded" as const, document: valid };
    }

    if (candidates.length === 0) {
      return { type, label: DOCUMENT_LABELS[type], state: "missing" as const, document: null };
    }

    const latest = candidates[0];
    return {
      type,
      label: DOCUMENT_LABELS[type],
      state: latest.status === "REJECTED" ? ("rejected" as const) : ("expired" as const),
      document: latest,
    };
  });
}

export function getMissingRequiredDocuments(
  profile: Pick<MerchantProfile, "businessType" | "documents">,
  now = new Date(),
): DocumentRequirementCheck[] {
  return getRequiredDocumentChecklist(profile, now).filter(
    (item) => item.state !== "uploaded",
  );
}
