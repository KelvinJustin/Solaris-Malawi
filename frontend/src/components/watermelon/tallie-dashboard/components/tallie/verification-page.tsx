import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { ResourceBoundary, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { FileUploader } from "@/components/ui/file-upload-1";
import { ApiError, api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { isEditable, statusMeta, type MerchantProfile } from "@/lib/profile";
import {
  DOCUMENT_LABELS,
  getRequiredDocumentChecklist,
} from "@/lib/document-requirements";
import { useAuth } from "@/lib/auth";
import { useResource } from "@/lib/use-resource";
import { DashboardLink } from "./navigation";

type DocumentType =
  | "NATIONAL_ID_FRONT"
  | "NATIONAL_ID_BACK"
  | "BUSINESS_REGISTRATION"
  | "TAX_CERTIFICATE"
  | "PROOF_OF_ADDRESS"
  | "DIRECTOR_ID";

type UploadIntent = {
  uploadId: string;
  uploadUrl: string;
  method: "PUT";
  contentType: string;
  maxFileSizeBytes: number;
};

const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: "NATIONAL_ID_FRONT", label: "National ID (front)" },
  { value: "NATIONAL_ID_BACK", label: "National ID (back)" },
  { value: "BUSINESS_REGISTRATION", label: "Business registration" },
  { value: "TAX_CERTIFICATE", label: "Tax certificate" },
  { value: "PROOF_OF_ADDRESS", label: "Proof of address" },
  { value: "DIRECTOR_ID", label: "Director ID" },
];

const ACCEPTED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

function documentLabel(value: string) {
  return (
    DOCUMENT_LABELS[value as DocumentType] ??
    value
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function VerificationContent({
  profile,
  onUpdated,
  setMessage,
}: {
  profile: MerchantProfile;
  onUpdated: () => void;
  setMessage: (message: string | null) => void;
}) {
  const { expireSession } = useAuth();
  const uploadSectionRef = useRef<HTMLElement>(null);
  const [documentType, setDocumentType] =
    useState<DocumentType>("NATIONAL_ID_FRONT");
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadResetKey, setUploadResetKey] = useState(0);
  const [uploadedDocLabel, setUploadedDocLabel] = useState<string | null>(
    null,
  );
  const editable = isEditable(profile.accountStatus);
  const documents = [...profile.documents].sort(
    (left, right) =>
      new Date(right.uploadedAt).getTime() -
      new Date(left.uploadedAt).getTime(),
  );
  const meta = statusMeta(profile.accountStatus);
  const requiredChecklist = getRequiredDocumentChecklist(profile);
  const missingRequired = requiredChecklist.filter(
    (item) => item.state !== "uploaded",
  );
  const uploadedRequiredCount =
    requiredChecklist.length - missingRequired.length;
  const canSubmit =
    Boolean(profile.businessName?.trim() && profile.businessType) &&
    missingRequired.length === 0;

  function focusUploadFor(type: DocumentType) {
    if (!editable) return;
    setDocumentType(type);
    setError(null);
    setMessage(null);
    uploadSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function uploadFileWithProgress(
    uploadFile: File,
    onProgress: (progress: number) => void,
  ): Promise<void> {
    if (!editable) {
      throw new Error("Verification is locked for this account.");
    }

    if (!ACCEPTED_TYPES.has(uploadFile.type)) {
      throw new Error("Choose a PDF, JPEG, or PNG file.");
    }

    setIsUploading(true);
    setError(null);
    setMessage(null);

    try {
      const intent = await api<UploadIntent>("/merchants/documents/upload-url", {
        method: "POST",
        body: { type: documentType, contentType: uploadFile.type },
      });

      if (
        uploadFile.size <= 0 ||
        uploadFile.size > intent.maxFileSizeBytes
      ) {
        throw new Error(
          `File must be larger than zero and no bigger than ${Math.floor(intent.maxFileSizeBytes / (1024 * 1024))} MiB.`,
        );
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(intent.method, intent.uploadUrl);
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(
              new Error(
                "The secure upload did not complete. Please try again.",
              ),
            );
          }
        };
        xhr.onerror = () =>
          reject(
            new Error(
              "Couldn't reach secure document storage. Check your connection and try again.",
            ),
          );
        xhr.setRequestHeader("Content-Type", intent.contentType);
        xhr.send(uploadFile);
      });

      await api(
        `/merchants/documents/${encodeURIComponent(intent.uploadId)}/complete`,
        { method: "POST" },
      );
      setUploadedDocLabel(documentLabel(documentType));
    } catch (uploadError) {
      if (uploadError instanceof ApiError && uploadError.status === 401) {
        expireSession();
      } else {
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : "Couldn't upload the document. Please try again.",
        );
      }
      throw uploadError;
    } finally {
      setIsUploading(false);
    }
  }

  function handleUploadSubmit() {
    setMessage(
      `${uploadedDocLabel ?? "Document"} uploaded for review.`,
    );
    setUploadResetKey((key) => key + 1);
    onUpdated();
  }

  async function submitForReview() {
    if (!editable || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await api("/merchants/profile/submit", { method: "POST" });
      setMessage("Your verification information was submitted for review.");
      onUpdated();
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.status === 401) {
        expireSession();
      } else {
        setError(
          submitError instanceof Error
            ? submitError.message
            : "Couldn't submit your verification information. Please try again.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
        <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-semibold">Verification status</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {meta.summary}
            </p>
          </div>
          <span className="shrink-0 pt-0.5 text-sm font-medium text-muted-foreground">
            {meta.label}
          </span>
        </div>
        <dl className="grid gap-4 pt-4 sm:grid-cols-3">
          <DateDetail label="Submitted" value={profile.submittedAt} />
          <DateDetail label="Approved" value={profile.approvedAt} />
          <DateDetail label="Profile updated" value={profile.updatedAt} />
        </dl>
        {profile.rejectionReason ? (
          <p className="mt-4 border-l-2 border-destructive pl-3 text-sm text-destructive">
            {profile.rejectionReason}
          </p>
        ) : null}
      </section>

      <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
        <header className="mb-4 border-b pb-3">
          <h2 className="font-semibold">Verification documents</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Uploaded documents and their latest review status.
          </p>
        </header>
        {documents.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">
            No documents have been uploaded.
          </p>
        ) : (
          <ul className="divide-y">
            {documents.map((document) => (
              <li
                key={document.id}
                className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="font-medium">{documentLabel(document.type)}</p>
                    <p className="text-xs text-muted-foreground">
                      Uploaded {formatDate(document.uploadedAt) ?? "date unavailable"}
                      {document.reviewedAt
                        ? ` · Reviewed ${formatDate(document.reviewedAt) ?? "date unavailable"}`
                        : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {document.mimeType} ·{" "}
                      {(document.fileSizeBytes / (1024 * 1024)).toFixed(2)} MiB
                      {document.expiresAt
                        ? ` · Expires ${formatDate(document.expiresAt) ?? "date unavailable"}`
                        : ""}
                    </p>
                    {document.rejectionNote ? (
                      <p className="mt-1 text-sm text-destructive">
                        {document.rejectionNote}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="w-fit px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {document.supersededAt
                    ? "Replaced"
                    : documentLabel(document.status)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {requiredChecklist.length > 0 ? (
        <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
          <header className="mb-4 border-b pb-3">
            <h2 className="font-semibold">Required documents</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Documents your business type must provide before submission.{" "}
              {uploadedRequiredCount} of {requiredChecklist.length} uploaded.
            </p>
          </header>
          <ul className="divide-y">
            {requiredChecklist.map((item) => (
              <li
                key={item.type}
                className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.state === "uploaded"
                      ? `Uploaded ${formatDate(item.document?.uploadedAt) ?? "date unavailable"}`
                      : item.state === "rejected"
                        ? "Rejected — upload a new copy"
                        : item.state === "expired"
                          ? "Expired — upload a new copy"
                          : "Not uploaded yet"}
                  </p>
                  {item.state === "rejected" && item.document?.rejectionNote ? (
                    <p className="mt-1 text-sm text-destructive">
                      {item.document.rejectionNote}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`w-fit px-2.5 py-1 text-xs font-medium ${
                      item.state === "uploaded"
                        ? "text-success"
                        : "text-muted-foreground"
                    }`}
                  >
                    {item.state === "uploaded"
                      ? "Uploaded"
                      : item.state === "rejected"
                        ? "Rejected"
                        : item.state === "expired"
                          ? "Expired"
                          : "Missing"}
                  </span>
                  {editable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => focusUploadFor(item.type)}
                    >
                      {item.state === "uploaded" ? "Replace" : "Upload"}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {editable ? (
        <section
          ref={uploadSectionRef}
          className="border bg-card px-4 py-4 sm:px-5 sm:py-5"
        >
          <header className="mb-4 border-b pb-3">
            <h2 className="font-semibold">Add or replace a document</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              PDF, JPEG, or PNG, up to 10 MiB. Solaris checks the file after
              upload; selecting a file alone does not submit it.
            </p>
          </header>
          <div className="mb-4 max-w-xs">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Document type
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={documentType}
                onChange={(event) =>
                  setDocumentType(event.currentTarget.value as DocumentType)
                }
                disabled={isUploading}
              >
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <FileUploader
            key={uploadResetKey}
            title="Upload document"
            description={`The file is stored as ${documentLabel(documentType)}. Solaris checks it after upload.`}
            maxFiles={1}
            maxSizeMB={10}
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            acceptedLabel="PDF, JPEG, or PNG · up to 10 MiB"
            submitLabel="Confirm upload"
            cancelLabel="Discard"
            className="shadow-none"
            onUploadFile={(uploadFile, onProgress) =>
              uploadFileWithProgress(uploadFile, onProgress)
            }
            onSubmit={handleUploadSubmit}
          />
          <div className="mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-2xl text-sm text-muted-foreground">
              {missingRequired.length > 0
                ? `Upload the required document(s): ${missingRequired
                    .map((item) => item.label)
                    .join(", ")}.`
                : !profile.businessName?.trim() || !profile.businessType
                  ? "Add your business name and business type in your profile before submitting."
                  : "Submit your profile after adding the required business details and documents. Solaris will validate the requirements."}
            </p>
            <Button
              type="button"
              onClick={() => void submitForReview()}
              disabled={isSubmitting || isUploading || !canSubmit}
            >
              {isSubmitting ? "Submitting…" : "Submit for review"}
            </Button>
          </div>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {editable ? (
        <p className="text-sm text-muted-foreground">
          Need to change your business details?{" "}
          <DashboardLink
            href="/account"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Edit business profile
          </DashboardLink>
        </p>
      ) : null}
    </div>
  );
}

function DateDetail({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">
        {formatDate(value) ?? "Not available"}
      </dd>
    </div>
  );
}

export function VerificationPage() {
  const profile = useResource(() => api<MerchantProfile>("/merchants/profile"));
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Verification</h1>
        <p className="text-sm text-muted-foreground">
          Submit business documents and follow their review status.
        </p>
      </header>
      {message ? (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      ) : null}
      <ResourceBoundary
        resource={profile}
        errorTitle="Couldn't load verification"
        loading={
          <div role="status" aria-live="polite" className="space-y-3">
            <span className="sr-only">Loading verification status…</span>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        {(data) => (
          <VerificationContent
            profile={data}
            onUpdated={profile.reload}
            setMessage={setMessage}
          />
        )}
      </ResourceBoundary>
    </div>
  );
}
