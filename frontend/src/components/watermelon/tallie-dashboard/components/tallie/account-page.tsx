import {
  useState,
  type FormEvent,
  type HTMLInputTypeAttribute,
  type ReactNode,
} from "react";
import { FileText, Pencil, Save, X } from "lucide-react";
import { ResourceBoundary } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusPill } from "@/components/StatusPill";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import {
  BUSINESS_TYPE_LABEL,
  isEditable,
  statusMeta,
  type BusinessType,
  type MerchantProfile,
  type UpdateMerchantProfileInput,
} from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { DashboardLink } from "./navigation";

const businessTypes: { value: BusinessType; label: string }[] = [
  { value: "INDIVIDUAL", label: BUSINESS_TYPE_LABEL.INDIVIDUAL },
  { value: "SOLE_TRADER", label: BUSINESS_TYPE_LABEL.SOLE_TRADER },
  { value: "PARTNERSHIP", label: BUSINESS_TYPE_LABEL.PARTNERSHIP },
  { value: "LIMITED_COMPANY", label: BUSINESS_TYPE_LABEL.LIMITED_COMPANY },
  { value: "NGO", label: BUSINESS_TYPE_LABEL.NGO },
];

type ProfileDraft = {
  businessName: string;
  tradingName: string;
  businessType: string;
  businessRegistrationNo: string;
  taxIdentificationNo: string;
  merchantCategoryCode: string;
  industryDescription: string;
  supportEmail: string;
  supportPhone: string;
  websiteUrl: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  district: string;
};

function createDraft(profile: MerchantProfile): ProfileDraft {
  return {
    businessName: profile.businessName ?? "",
    tradingName: profile.tradingName ?? "",
    businessType: profile.businessType ?? "",
    businessRegistrationNo: profile.businessRegistrationNo ?? "",
    taxIdentificationNo: profile.taxIdentificationNo ?? "",
    merchantCategoryCode: profile.merchantCategoryCode ?? "",
    industryDescription: profile.industryDescription ?? "",
    supportEmail: profile.supportEmail ?? "",
    supportPhone: profile.supportPhone ?? "",
    websiteUrl: profile.websiteUrl ?? "",
    addressLine1: profile.addressLine1 ?? "",
    addressLine2: profile.addressLine2 ?? "",
    city: profile.city ?? "",
    district: profile.district ?? "",
  };
}

function createPatch(draft: ProfileDraft): UpdateMerchantProfileInput {
  const nullable = (value: string) => value.trim() || null;
  return {
    businessName: nullable(draft.businessName),
    tradingName: nullable(draft.tradingName),
    businessType:
      businessTypes.find((type) => type.value === draft.businessType)?.value ??
      null,
    businessRegistrationNo: nullable(draft.businessRegistrationNo),
    taxIdentificationNo: nullable(draft.taxIdentificationNo),
    merchantCategoryCode: nullable(draft.merchantCategoryCode),
    industryDescription: nullable(draft.industryDescription),
    supportEmail: nullable(draft.supportEmail),
    supportPhone: nullable(draft.supportPhone),
    websiteUrl: nullable(draft.websiteUrl),
    addressLine1: nullable(draft.addressLine1),
    addressLine2: nullable(draft.addressLine2),
    city: nullable(draft.city),
    district: nullable(draft.district),
  };
}

function displayValue(value: string | null | undefined) {
  return value?.trim() || "Not provided";
}

function humanize(value: string) {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function AccountSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <header className="mb-5 border-b pb-3">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </header>
      {children}
    </section>
  );
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">
        {displayValue(value)}
      </dd>
    </div>
  );
}

function EditField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

function ReadOnlyDetails({ profile }: { profile: MerchantProfile }) {
  const businessType = profile.businessType
    ? BUSINESS_TYPE_LABEL[profile.businessType]
    : null;
  const address = [
    profile.addressLine1,
    profile.addressLine2,
    profile.country === "MW" ? "Malawi" : profile.country,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <AccountSection title="Business details">
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Detail label="Business name" value={profile.businessName} />
          <Detail label="Trading name" value={profile.tradingName} />
          <Detail label="Business type" value={businessType} />
          <Detail
            label="Registration number"
            value={profile.businessRegistrationNo}
          />
          <Detail label="Tax ID / TPIN" value={profile.taxIdentificationNo} />
          <Detail
            label="Merchant category code"
            value={profile.merchantCategoryCode}
          />
          <Detail label="Industry" value={profile.industryDescription} />
        </dl>
      </AccountSection>

      <AccountSection title="Contact and location">
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Detail label="Support email" value={profile.supportEmail} />
          <Detail label="Support phone" value={profile.supportPhone} />
          <Detail label="Website" value={profile.websiteUrl} />
          <Detail label="Business address" value={address} />
          <Detail label="City" value={profile.city} />
          <Detail label="District" value={profile.district} />
        </dl>
      </AccountSection>
    </div>
  );
}

export function AccountPage() {
  const { merchant, expireSession } = useAuth();
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const displayName =
    merchant?.name.trim() || merchant?.email.split("@")[0] || "Account";

  function startEditing(data: MerchantProfile) {
    setDraft(createDraft(data));
    setSaveError(null);
    setSaveMessage(null);
    setIsEditing(true);
  }

  function updateDraft(field: keyof ProfileDraft, value: string) {
    setDraft((current) =>
      current ? { ...current, [field]: value } : current,
    );
    setSaveError(null);
    setSaveMessage(null);
  }

  function cancelEditing() {
    setIsEditing(false);
    setDraft(null);
    setSaveError(null);
  }

  async function saveProfile(
    event: FormEvent<HTMLFormElement>,
    data: MerchantProfile,
  ) {
    event.preventDefault();
    if (!draft || isSaving || !isEditable(data.accountStatus)) return;

    setIsSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      await api<unknown>("/merchants/profile", {
        method: "PATCH",
        body: createPatch(draft),
      });
      setIsEditing(false);
      setDraft(null);
      setSaveMessage("Business profile updated.");
      profile.reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else {
        setSaveError(
          error instanceof Error
            ? error.message
            : "Couldn't save your profile. Please try again.",
        );
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Account</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {displayName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your sign-in details, business profile, and verification status.
          </p>
        </div>
        <DashboardLink
          href="/"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Back to overview
        </DashboardLink>
      </header>

      {saveMessage ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm font-medium text-success"
        >
          {saveMessage}
        </p>
      ) : null}

      <ResourceBoundary
        resource={profile}
        errorTitle="Couldn't load your account"
        loading={
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border bg-card p-6 text-sm text-muted-foreground"
          >
            Loading account details…
          </div>
        }
      >
        {(data) => {
          const meta = statusMeta(data.accountStatus);
          const editable = isEditable(data.accountStatus);
          const documents = data.documents.filter(
            (document) => !document.supersededAt,
          );
          const lastUpdated = formatDate(data.updatedAt);

          return (
            <div className="flex flex-col gap-5">
              <AccountSection title="Account status">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <StatusPill status={data.accountStatus} />
                    {editable && !isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => startEditing(data)}
                      >
                        <Pencil />
                        Edit business details
                      </Button>
                    ) : null}
                  </div>
                  <p className="max-w-3xl text-sm text-muted-foreground">
                    {meta.summary}
                  </p>
                  {data.accountStatus === "REJECTED" && data.rejectionReason ? (
                    <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
                      {data.rejectionReason}
                    </p>
                  ) : null}
                  <dl className="grid gap-4 border-t pt-4 sm:grid-cols-3">
                    <Detail
                      label="Submitted"
                      value={formatDate(data.submittedAt) ?? "Not submitted"}
                    />
                    <Detail
                      label="Approved"
                      value={formatDate(data.approvedAt) ?? "Not approved"}
                    />
                    <Detail
                      label="Profile updated"
                      value={lastUpdated ?? "Unavailable"}
                    />
                  </dl>
                </div>
              </AccountSection>

              <div className="grid gap-5 xl:grid-cols-2">
                <div className="xl:col-span-2">
                  <AccountSection
                    title="Sign-in details"
                    description="Name and email used to sign in to Solaris."
                  >
                    <dl className="grid gap-5 sm:grid-cols-3">
                      <Detail label="Account holder" value={displayName} />
                      <Detail label="Email address" value={merchant?.email} />
                      <Detail label="Profile ID" value={data.id} />
                    </dl>
                  </AccountSection>
                </div>

                {isEditing && draft ? (
                  <form
                    className="flex flex-col gap-5 xl:col-span-2"
                    onSubmit={(event) => void saveProfile(event, data)}
                  >
                    <fieldset
                      disabled={isSaving}
                      className="flex flex-col gap-5 border-0 p-0"
                    >
                      <div className="grid gap-5 xl:grid-cols-2">
                        <AccountSection
                          title="Business details"
                          description="Update the information associated with your merchant account."
                        >
                          <div className="grid gap-4 sm:grid-cols-2">
                            <EditField
                              label="Business name"
                              value={draft.businessName}
                              onChange={(value) =>
                                updateDraft("businessName", value)
                              }
                            />
                            <EditField
                              label="Trading name"
                              value={draft.tradingName}
                              onChange={(value) =>
                                updateDraft("tradingName", value)
                              }
                            />
                            <label className="flex flex-col gap-1.5 text-sm font-medium">
                              Business type
                              <select
                                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                value={draft.businessType}
                                onChange={(event) =>
                                  updateDraft(
                                    "businessType",
                                    event.currentTarget.value,
                                  )
                                }
                              >
                                <option value="">Select a business type</option>
                                {businessTypes.map((type) => (
                                  <option key={type.value} value={type.value}>
                                    {type.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <EditField
                              label="Registration number"
                              value={draft.businessRegistrationNo}
                              onChange={(value) =>
                                updateDraft("businessRegistrationNo", value)
                              }
                            />
                            <EditField
                              label="Tax ID / TPIN"
                              value={draft.taxIdentificationNo}
                              onChange={(value) =>
                                updateDraft("taxIdentificationNo", value)
                              }
                            />
                            <EditField
                              label="Merchant category code"
                              value={draft.merchantCategoryCode}
                              onChange={(value) =>
                                updateDraft("merchantCategoryCode", value)
                              }
                            />
                            <EditField
                              label="Industry"
                              value={draft.industryDescription}
                              onChange={(value) =>
                                updateDraft("industryDescription", value)
                              }
                            />
                          </div>
                        </AccountSection>

                        <AccountSection
                          title="Contact and location"
                          description="How customers and our team can reach your business."
                        >
                          <div className="grid gap-4 sm:grid-cols-2">
                            <EditField
                              label="Support email"
                              type="email"
                              value={draft.supportEmail}
                              onChange={(value) =>
                                updateDraft("supportEmail", value)
                              }
                            />
                            <EditField
                              label="Support phone"
                              type="tel"
                              placeholder="+265…"
                              value={draft.supportPhone}
                              onChange={(value) =>
                                updateDraft("supportPhone", value)
                              }
                            />
                            <EditField
                              label="Website"
                              type="url"
                              placeholder="https://example.com"
                              value={draft.websiteUrl}
                              onChange={(value) =>
                                updateDraft("websiteUrl", value)
                              }
                            />
                            <EditField
                              label="Address line 1"
                              value={draft.addressLine1}
                              onChange={(value) =>
                                updateDraft("addressLine1", value)
                              }
                            />
                            <EditField
                              label="Address line 2"
                              value={draft.addressLine2}
                              onChange={(value) =>
                                updateDraft("addressLine2", value)
                              }
                            />
                            <EditField
                              label="City"
                              value={draft.city}
                              onChange={(value) => updateDraft("city", value)}
                            />
                            <EditField
                              label="District"
                              value={draft.district}
                              onChange={(value) =>
                                updateDraft("district", value)
                              }
                            />
                          </div>
                        </AccountSection>
                      </div>
                    </fieldset>

                    {saveError ? (
                      <p
                        role="alert"
                        className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                      >
                        {saveError}
                      </p>
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSaving}
                        onClick={cancelEditing}
                      >
                        <X />
                        Cancel
                      </Button>
                      <Button type="submit" disabled={isSaving}>
                        <Save />
                        {isSaving ? "Saving…" : "Save changes"}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="xl:col-span-2">
                    <ReadOnlyDetails profile={data} />
                  </div>
                )}
              </div>

              <AccountSection
                title="Verification documents"
                description="Current documents attached to your merchant profile."
              >
                {documents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No documents have been uploaded.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {documents.map((document) => (
                      <li
                        key={document.id}
                        className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {humanize(document.type)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Uploaded{" "}
                              {formatDate(document.uploadedAt) ?? "date unavailable"}
                            </p>
                            {document.rejectionNote ? (
                              <p className="mt-1 text-xs text-destructive">
                                {document.rejectionNote}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <span className="w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                          {humanize(document.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </AccountSection>

              {!editable ? (
                <p className="text-xs text-muted-foreground">
                  Business profile changes are locked while your application is
                  submitted, under review, approved, or suspended.
                </p>
              ) : null}
            </div>
          );
        }}
      </ResourceBoundary>
    </div>
  );
}
