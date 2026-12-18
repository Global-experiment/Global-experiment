"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { applyAppearance, type Appearance } from "@/shared/ui/appearance";
import { adminApi, AdminApiError, endSession } from "../api/client";
import { adminDisplayName, type AdminPrincipal, type Profile } from "../api/types";
import { useAdminData } from "../api/useAdminData";
import { ExpertiseField } from "../expertise/ExpertiseField";
import { linkedExpertiseOption } from "../expertise/expertiseOptions";
import { useLeaveGuard } from "../record/useLeaveGuard";
import { LIMIT_HINTS } from "../relationLimits";
import { GrantChips } from "../services/accessDisplay";
import { useCan } from "../session";
import { AccountAvatar, accountPictureUrl } from "../ui/AccountAvatar";
import { AdminIcon, type AdminIconName } from "../ui/adminIcons";
import { AdminButton, focusRing, StatusMessage } from "../ui/controls";
import { AutoGrowTextarea, errorIdFor, FieldError, invalidProps, Pills, PropertyRow, ReadOnlyValue, recordInput, RecordLayout } from "../ui/RecordForm";
import { useFieldValidation } from "../ui/fieldValidation";
import { FIELD_LIMITS, FIELD_MESSAGES, isEmail } from "@/shared/validation/fieldRules";
import type { RelationOption } from "../ui/RelationPicker";
import { useToast } from "../ui/Toast";
import { PasswordChecklist } from "./PasswordChecklist";
import { passwordAccepted } from "./passwordRules";

const MAX_DISPLAY_NAME = 80;
const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const PICTURE_MAX_BYTES = 2 * 1024 * 1024;
const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

interface Draft {
  displayName: string;
  description: string;
  expertise: RelationOption[];
  timeZone: string;
  appearance: Appearance;
}

const toDraft = (profile: Profile): Draft => ({
  displayName: profile.displayName ?? "",
  description: profile.description ?? "",
  expertise: profile.expertise.map(linkedExpertiseOption),
  timeZone: profile.timeZone ?? "",
  appearance: profile.appearance,
});

const ids = (options: RelationOption[]) => options.map((option) => option.id).join();

const failure = (caught: unknown, fallback: string) => (caught instanceof AdminApiError ? (caught.issues[0]?.message ?? caught.message) : fallback);

/** The IANA zones this browser knows, for the Time zone select. */
function useTimeZones(current: string): string[] {
  return useMemo(() => {
    let zones: string[] = [];
    try {
      zones = Intl.supportedValuesOf("timeZone");
    } catch {
      zones = [];
    }
    return current && !zones.includes(current) ? [current, ...zones] : zones;
  }, [current]);
}

/**
 * /admin/profile — Profile settings (admin-desktop.pdf p18), for every
 * account, a role or not (an account made from an invitation link lands
 * here first, OPS-141): display name, description (OPS-144), expertise
 * (OPS-135), profile picture, time zone, appearance (System,
 * Light, Dark — previewed at once, kept on Save changes), email, the
 * read-only Account ID and the account's service access. The panel:
 * Save changes, then Discard changes, Change email, Change password,
 * Sign out and Deactivate account. Email, password and deactivation ask
 * for the current password.
 */
export function ProfileScreen({ admin }: { admin: AdminPrincipal }) {
  const router = useRouter();
  const toast = useToast();
  const profile = useAdminData<Profile>("/profile");
  const canSeeAccess = useCan("access.read");
  const [edit, setEdit] = useState<{ version: string; draft: Draft } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(true);
  const [dialog, setDialog] = useState<"email" | "password" | "deactivate" | null>(null);
  const [pictureVersion, setPictureVersion] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  // Archive-only (ADR 017): removed and replaced pictures are kept, and can be used again.
  const previousPictures = useAdminData<{ id: string; uploadedAt: string; archivedAt: string }[]>("/profile/pictures");

  const loaded = profile.data;
  const version = loaded ? `${loaded.id}@${loaded.updatedAt}` : "";
  const base = loaded ? toDraft(loaded) : null;
  const draft = edit?.version === version ? edit.draft : base;
  const zones = useTimeZones(draft?.timeZone ?? "");
  const dirty =
    !!base &&
    !!draft &&
    (draft.displayName.trim() !== base.displayName.trim() ||
      draft.description.trim() !== base.description.trim() ||
      ids(draft.expertise) !== ids(base.expertise) ||
      draft.timeZone !== base.timeZone ||
      draft.appearance !== base.appearance);
  // save and discard are function declarations below: the prompt calls them only once the profile is loaded.
  const guard = useLeaveGuard(dirty, { submit: () => save(), discard: () => discard() });

  // The appearance previews as soon as it's picked; leaving with it unsaved puts the saved one back.
  const savedAppearance = useRef<Appearance | undefined>(undefined);
  const saved = base?.appearance;
  useEffect(() => {
    savedAppearance.current = saved;
  }, [saved]);
  const shownAppearance = draft?.appearance;
  useEffect(() => {
    if (shownAppearance) applyAppearance(shownAppearance);
  }, [shownAppearance]);
  useEffect(
    () => () => {
      if (savedAppearance.current) applyAppearance(savedAppearance.current);
    },
    [],
  );

  if (profile.error || !loaded || !draft || !base) {
    return (
      <RecordLayout backHref="/admin" backLabel="the admin" title="Profile settings">
        {profile.error ? <StatusMessage tone="error">{profile.error.message}</StatusMessage> : <StatusMessage>Loading your profile…</StatusMessage>}
      </RecordLayout>
    );
  }

  const set = <Key extends keyof Draft>(key: Key, value: Draft[Key]) => setEdit({ version, draft: { ...draft, [key]: value } });
  function discard() {
    setEdit(null);
    setError(null);
  }

  /** True when the changes were saved. */
  async function save(event?: React.FormEvent): Promise<boolean> {
    event?.preventDefault();
    if (!dirty || busy) return false;
    setBusy("saving");
    setError(null);
    const body: Record<string, unknown> = {};
    if (draft!.displayName.trim() !== base!.displayName.trim()) body.displayName = draft!.displayName.trim() || null;
    if (draft!.description.trim() !== base!.description.trim()) body.description = draft!.description.trim() || null;
    if (ids(draft!.expertise) !== ids(base!.expertise)) body.expertiseIds = draft!.expertise.map((option) => option.id);
    if (draft!.timeZone !== base!.timeZone) body.timeZone = draft!.timeZone || null;
    if (draft!.appearance !== base!.appearance) body.appearance = draft!.appearance;
    try {
      const updated = await adminApi<Profile>("/profile", { method: "PATCH", body });
      guard.release();
      // The saved profile shows at once: reloading it left a moment where the form showed the old values
      // and dropped anything typed in it.
      profile.replace(updated);
      setEdit(null);
      toast("Profile updated");
      router.refresh(); // the user card, appearance and time zone come from the session (layout)
      return true;
    } catch (caught) {
      setError(failure(caught, "Couldn't save."));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File) {
    setError(null);
    if (!PICTURE_TYPES.includes(file.type)) return setError("Use a PNG, JPEG or WebP image.");
    if (file.size > PICTURE_MAX_BYTES) return setError("The picture can be at most 2 MB.");
    setBusy("picture");
    try {
      const form = new FormData();
      form.append("file", file);
      await adminApi<Profile>("/profile/picture", { method: "POST", body: form });
      setPictureVersion((value) => value + 1);
      profile.reload();
      previousPictures.reload();
      toast("Profile picture updated");
      router.refresh();
    } catch (caught) {
      setError(failure(caught, "Couldn't upload the picture."));
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function removePicture() {
    setBusy("picture");
    setError(null);
    try {
      await adminApi<Profile>("/profile/picture", { method: "DELETE" });
      profile.reload();
      previousPictures.reload();
      toast("Profile picture removed");
      router.refresh();
    } catch (caught) {
      setError(failure(caught, "Couldn't remove the picture."));
    } finally {
      setBusy(null);
    }
  }

  async function restorePreviousPicture(id: string) {
    setBusy("picture");
    setError(null);
    try {
      await adminApi<Profile>(`/profile/pictures/${id}/restore`, { method: "POST" });
      setPictureVersion((value) => value + 1);
      profile.reload();
      previousPictures.reload();
      toast("Profile picture updated");
      router.refresh();
    } catch (caught) {
      setError(failure(caught, "Couldn't use that picture."));
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    setBusy("signing-out");
    try {
      await endSession(async () => {
        await adminApi("/auth/logout", { method: "POST" });
        guard.release();
      });
    } catch {
      setBusy(null);
      setError("Couldn't sign out. Please try again.");
    }
  }

  const panel = (
    <div className="flex flex-col gap-2 pt-1">
      <button
        type="submit"
        form="profile-form"
        disabled={!dirty || busy !== null}
        className={`flex h-8 w-full cursor-pointer items-center rounded-control px-2 text-body font-bold text-text-primary ring-1 ring-line disabled:cursor-not-allowed disabled:text-text-muted ${focusRing}`}
      >
        {busy === "saving" ? "Saving…" : "Save changes"}
      </button>
      <div className="flex flex-col rounded-control ring-1 ring-line">
        <MenuRow icon={menuOpen ? "expand_less" : "expand_more"} onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}>
          {menuOpen ? "Close" : "More options"}
        </MenuRow>
        {menuOpen ? (
          <>
            <MenuRow icon="restart_alt" onClick={discard} disabled={!dirty || busy !== null}>
              Discard changes
            </MenuRow>
            <MenuRow icon="alternate_email" onClick={() => setDialog("email")} disabled={busy !== null}>
              Change email
            </MenuRow>
            <MenuRow icon="lock_reset" onClick={() => setDialog("password")} disabled={busy !== null}>
              Change password
            </MenuRow>
            <MenuRow icon="logout" onClick={() => void signOut()} disabled={busy !== null}>
              {busy === "signing-out" ? "Signing out…" : "Sign out"}
            </MenuRow>
            <MenuRow icon="delete_forever" onClick={() => setDialog("deactivate")} disabled={busy !== null}>
              Deactivate account
            </MenuRow>
          </>
        ) : null}
      </div>
    </div>
  );

  return (
    <RecordLayout backHref="/admin" backLabel="the admin" title="Profile settings" panel={panel}>
      {guard.prompt}
      <form id="profile-form" onSubmit={(event) => void save(event)} noValidate className="flex flex-col gap-4">
        {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
        <PropertyRow icon="title" label="Display name" htmlFor="profile-display-name">
          <input
            id="profile-display-name"
            value={draft.displayName}
            onChange={(event) => set("displayName", event.target.value)}
            maxLength={MAX_DISPLAY_NAME}
            autoComplete="name"
            placeholder={adminDisplayName({ email: loaded.email, displayName: null })}
            className={recordInput}
          />
        </PropertyRow>
        <PropertyRow icon="title" label="Description" htmlFor="profile-description">
          <AutoGrowTextarea
            id="profile-description"
            value={draft.description}
            onChange={(event) => set("description", event.target.value)}
            maxLength={5000}
            placeholder="Add a description"
          />
        </PropertyRow>
        <PropertyRow icon="expertise" label="Expertise">
          <ExpertiseField selected={draft.expertise} onChange={(next) => set("expertise", next)} limitMessage={LIMIT_HINTS.accountExpertise} />
        </PropertyRow>
        <PropertyRow icon="image" label="Profile picture">
          <div className="flex flex-wrap items-center gap-2">
            <AccountAvatar
              name={adminDisplayName(loaded)}
              picture={loaded.hasPicture ? accountPictureUrl(loaded.id, `${loaded.updatedAt}-${pictureVersion}`) : null}
              size={32}
            />
            <input
              ref={fileInput}
              id="profile-picture"
              type="file"
              accept={PICTURE_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <AdminButton icon="add" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
              {busy === "picture" ? "Uploading…" : loaded.hasPicture ? "Replace the picture" : "Add a profile picture"}
            </AdminButton>
            {loaded.hasPicture ? (
              <AdminButton icon="close" onClick={() => void removePicture()} disabled={busy !== null}>
                Remove
              </AdminButton>
            ) : null}
            <span className="w-full text-meta text-text-muted">PNG, JPEG or WebP, up to 2 MB.</span>
          </div>
        </PropertyRow>
        {previousPictures.data && previousPictures.data.length > 0 ? (
          <PropertyRow icon="image" label="Previous pictures">
            <ul aria-label="Previous pictures" className="flex flex-wrap items-center gap-2">
              {previousPictures.data.map((picture) => (
                <li key={picture.id}>
                  <button
                    type="button"
                    onClick={() => void restorePreviousPicture(picture.id)}
                    disabled={busy !== null}
                    aria-label="Use this picture again"
                    title="Use this picture again"
                    className={`flex rounded-full ${focusRing}`}
                  >
                    <AccountAvatar name={adminDisplayName(loaded)} picture={`/api/admin/profile/pictures/${picture.id}`} size={32} />
                  </button>
                </li>
              ))}
            </ul>
          </PropertyRow>
        ) : null}
        <PropertyRow icon="select" label="Time zone" htmlFor="profile-time-zone">
          <span className="relative flex">
            <select
              id="profile-time-zone"
              value={draft.timeZone}
              onChange={(event) => set("timeZone", event.target.value)}
              className={`${recordInput} w-full cursor-pointer appearance-none pr-8 ring-1 ring-line`}
            >
              <option value="">Automatic (this device&rsquo;s time zone)</option>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-text-muted">
              <AdminIcon name="arrow_drop_down" />
            </span>
          </span>
        </PropertyRow>
        <PropertyRow icon="select" label="Appearance">
          <Pills label="Appearance" options={APPEARANCES} value={draft.appearance} onChange={(value) => set("appearance", value as Appearance)} />
        </PropertyRow>
        <PropertyRow icon="alternate_email" label="Email">
          <ReadOnlyValue>{loaded.email}</ReadOnlyValue>
        </PropertyRow>
        <PropertyRow icon="title" label="Account ID">
          <ReadOnlyValue>{loaded.accountId}</ReadOnlyValue>
          <span className="text-meta text-text-primary">Read only.</span>
        </PropertyRow>
        <PropertyRow icon="arrow_outward" label="Service access">
          <GrantChips grants={loaded.permissions} format="list" link={canSeeAccess} empty="No service access." />
        </PropertyRow>
        <PropertyRow icon="lock" label="Role">
          <ReadOnlyValue>{admin.roleLabel}</ReadOnlyValue>
        </PropertyRow>
      </form>
      {dialog === "email" ? (
        <PasswordDialog
          title="Change email"
          action="Change email"
          onClose={() => setDialog(null)}
          newEmail
          run={async (currentPassword, email) => {
            await adminApi<Profile>("/profile/email", { method: "POST", body: { currentPassword, email: email.trim() } });
            profile.reload();
            toast("Email changed");
            router.refresh();
          }}
        />
      ) : null}
      {dialog === "password" ? (
        <PasswordDialog
          title="Change password"
          action="Change password"
          onClose={() => setDialog(null)}
          newPassword={{ email: loaded.email, name: loaded.displayName }}
          run={async (currentPassword, newPassword) => {
            await adminApi("/profile/password", { method: "POST", body: { currentPassword, newPassword } });
            toast("Password changed — other sessions were signed out");
          }}
        />
      ) : null}
      {dialog === "deactivate" ? (
        <PasswordDialog
          title="Deactivate your account?"
          action="Deactivate account"
          intro={
            <>
              You&rsquo;ll be signed out everywhere and can&rsquo;t sign in again until a Rootadmin reactivates the account. Your history stays. The last active
              Rootadmin can&rsquo;t be deactivated.
            </>
          }
          onClose={() => setDialog(null)}
          run={async (currentPassword) => {
            await endSession(async () => {
              await adminApi("/profile/deactivate", { method: "POST", body: { currentPassword } });
              guard.release();
            });
          }}
        />
      ) : null}
    </RecordLayout>
  );
}

/** A row of p18's panel menu: the glyph, then the bold label; rows share one ring, 1px rules between them. */
function MenuRow({ icon, children, ...rest }: { icon: AdminIconName; children: ReactNode } & Omit<React.ComponentProps<"button">, "children" | "type">) {
  return (
    <button
      type="button"
      className={`flex h-8 w-full cursor-pointer items-center gap-2 px-2 text-body font-bold text-text-primary not-first:shadow-[0_-1px_0_0_var(--color-line)] disabled:cursor-not-allowed disabled:text-text-muted ${focusRing}`}
      {...rest}
    >
      <AdminIcon name={icon} />
      {children}
    </button>
  );
}

/**
 * A dialog that asks for the current password, plus a new email (`newEmail`) or a new password with its
 * checklist (`newPassword`). Each field is checked when it is left, then as it changes; submitting checks
 * all of them and focuses the first one to fix (OPS-70).
 */
function PasswordDialog({
  title,
  action,
  intro,
  newEmail = false,
  newPassword,
  onClose,
  run,
}: {
  title: string;
  action: string;
  intro?: ReactNode;
  newEmail?: boolean;
  newPassword?: { email: string; name: string | null };
  onClose: () => void;
  run: (currentPassword: string, value: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const rulesId = useId();
  const [current, setCurrent] = useState("");
  const [value, setValue] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { value: `${titleId}-value`, repeat: `${titleId}-repeat`, current: `${titleId}-current` } as const;
  const validation = useFieldValidation(["value", "repeat", "current"] as const, (field) => ids[field]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const errors: Partial<Record<"value" | "repeat" | "current", string>> = {};
  if (newEmail && !value.trim()) errors.value = "Enter the new email.";
  else if (newEmail && !isEmail(value)) errors.value = FIELD_MESSAGES.email;
  if (newPassword && !passwordAccepted(value, newPassword)) errors.value = "Choose a password that meets every rule below.";
  if (newPassword && repeat !== value) errors.repeat = "The two passwords differ.";
  if (!current) errors.current = "Enter your current password.";
  const shown = validation.shown(errors);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!validation.checkAll(errors)) return;
    setBusy(true);
    setError(null);
    try {
      await run(current, value);
      dialog.current?.close();
    } catch (caught) {
      setError(failure(caught, "That didn't work. Please try again."));
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[440px] max-w-[calc(100vw-32px)] rounded-control border border-line bg-surface-base p-3 text-body text-text-primary backdrop:bg-black/60"
    >
      <h2 id={titleId} className="font-bold">
        {title}
      </h2>
      <form onSubmit={(event) => void submit(event)} noValidate className="mt-3 flex flex-col gap-2">
        {intro ? <p className="text-text-muted">{intro}</p> : null}
        {newEmail ? (
          <div>
            <label htmlFor={ids.value} className="text-text-muted">
              New email
            </label>
            <input
              id={ids.value}
              type="email"
              inputMode="email"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => validation.leave("value")}
              {...invalidProps(ids.value, shown.value)}
              maxLength={FIELD_LIMITS.email}
              autoComplete="email"
              spellCheck={false}
              className={recordInput}
            />
            <FieldError fieldId={ids.value} message={shown.value} />
          </div>
        ) : null}
        {newPassword ? (
          <>
            <div>
              <label htmlFor={ids.value} className="text-text-muted">
                New password
              </label>
              <input
                id={ids.value}
                type="password"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => validation.leave("value")}
                maxLength={200}
                autoComplete="new-password"
                aria-invalid={shown.value ? true : undefined}
                aria-describedby={shown.value ? `${errorIdFor(ids.value)} ${rulesId}` : rulesId}
                className={recordInput}
              />
              <FieldError fieldId={ids.value} message={shown.value} />
            </div>
            <PasswordChecklist id={rulesId} password={value} email={newPassword.email} name={newPassword.name} />
            <div>
              <label htmlFor={ids.repeat} className="text-text-muted">
                Repeat the new password
              </label>
              <input
                id={ids.repeat}
                type="password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                onBlur={() => validation.leave("repeat")}
                {...invalidProps(ids.repeat, shown.repeat)}
                maxLength={200}
                autoComplete="new-password"
                className={recordInput}
              />
              <FieldError fieldId={ids.repeat} message={shown.repeat} />
            </div>
          </>
        ) : null}
        <div>
          <label htmlFor={ids.current} className="text-text-muted">
            Current password
          </label>
          <input
            id={ids.current}
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            onBlur={() => validation.leave("current")}
            {...invalidProps(ids.current, shown.current)}
            maxLength={200}
            autoComplete="current-password"
            className={recordInput}
          />
          <FieldError fieldId={ids.current} message={shown.current} />
        </div>
        {error ? (
          <p role="alert" className="text-meta">
            {error}
          </p>
        ) : null}
        <p className="mt-1 flex justify-end gap-2">
          <AdminButton onClick={() => dialog.current?.close()} disabled={busy}>
            Cancel
          </AdminButton>
          <AdminButton type="submit" disabled={busy}>
            {busy ? "Working…" : action}
          </AdminButton>
        </p>
      </form>
    </dialog>
  );
}
