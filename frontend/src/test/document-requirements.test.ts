import { describe, expect, it } from "vitest";
import {
  getDocumentRequirements,
  getMissingRequiredDocuments,
  getRequiredDocumentChecklist,
} from "@/lib/document-requirements";
import type { MerchantProfile } from "@/lib/profile";

type ProfileDocument = MerchantProfile["documents"][number];

function makeDocument(
  overrides: Partial<ProfileDocument>,
): ProfileDocument {
  return {
    id: "doc-1",
    type: "NATIONAL_ID_FRONT",
    status: "PENDING",
    mimeType: "image/jpeg",
    fileSizeBytes: 1024,
    rejectionNote: null,
    reviewedAt: null,
    expiresAt: null,
    uploadedAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    supersededAt: null,
    supersededByDocumentId: null,
    ...overrides,
  };
}

const now = new Date("2026-12-06T00:00:00.000Z");

describe("document requirements", () => {
  it("returns the required documents for an individual", () => {
    expect(getDocumentRequirements("INDIVIDUAL").required).toEqual([
      "NATIONAL_ID_FRONT",
      "NATIONAL_ID_BACK",
    ]);
  });

  it("requires tax and director documents for a limited company", () => {
    expect(getDocumentRequirements("LIMITED_COMPANY").required).toContain(
      "TAX_CERTIFICATE",
    );
    expect(getDocumentRequirements("LIMITED_COMPANY").required).toContain(
      "DIRECTOR_ID",
    );
  });

  it("marks pending uploads as uploaded and reports the missing back of the ID", () => {
    const checklist = getRequiredDocumentChecklist(
      {
        businessType: "INDIVIDUAL",
        documents: [makeDocument({})],
      },
      now,
    );

    expect(checklist).toEqual([
      expect.objectContaining({ type: "NATIONAL_ID_FRONT", state: "uploaded" }),
      expect.objectContaining({ type: "NATIONAL_ID_BACK", state: "missing" }),
    ]);
    expect(
      getMissingRequiredDocuments(
        { businessType: "INDIVIDUAL", documents: [makeDocument({})] },
        now,
      ).map((item) => item.type),
    ).toEqual(["NATIONAL_ID_BACK"]);
  });

  it("ignores superseded documents and reports rejected or expired current copies", () => {
    const checklist = getRequiredDocumentChecklist(
      {
        businessType: "INDIVIDUAL",
        documents: [
          makeDocument({
            id: "old-front",
            status: "APPROVED",
            supersededAt: "2026-12-02T10:00:00.000Z",
            supersededByDocumentId: "new-front",
          }),
          makeDocument({
            id: "new-front",
            status: "REJECTED",
            rejectionNote: "Photo is blurry",
            uploadedAt: "2026-12-02T10:00:00.000Z",
          }),
          makeDocument({
            id: "back",
            type: "NATIONAL_ID_BACK",
            expiresAt: "2026-12-05T00:00:00.000Z",
          }),
        ],
      },
      now,
    );

    expect(checklist.find((item) => item.type === "NATIONAL_ID_FRONT")?.state).toBe(
      "rejected",
    );
    expect(checklist.find((item) => item.type === "NATIONAL_ID_BACK")?.state).toBe(
      "expired",
    );
  });

  it("returns no required checklist when the business type is not set", () => {
    expect(
      getRequiredDocumentChecklist(
        { businessType: null, documents: [makeDocument({})] },
        now,
      ),
    ).toEqual([]);
  });
});
