// The first thing a new account sees: a pop-up that asks for a name and a
// permanent handle before anything else. The header opens it on every page
// while a signed-in account has no profile, so it cannot be skipped.
import type { Profile } from "./account-types.js";
import {
  avatarImage,
  createAvatarPicker,
  randomAvatarId,
  type AvatarId,
} from "./avatar.js";
import { apiFetch } from "./lib/api.js";
import {
  intentPath,
  WELCOME_COPY,
  WELCOME_LINES,
  welcomeTitle,
} from "./first-run-copy.js";
import { guideList } from "./first-run-view.js";
import { formatCoins } from "./lib/coin-format.js";
import { claimWelcome, readCoins, spendable } from "./lib/coins.js";
import { TOPIC_CATEGORIES } from "../src/features/discovery/topic-categories.ts";

const handlePattern = /^[a-z0-9][a-z0-9-]{2,39}$/;
const handleHelp = "Lowercase letters, numbers and hyphens.";

/** Turns what someone types into a valid handle as they type it. */
export function normalizeHandle(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s_.]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 40);
}

function handleProblem(value: string) {
  if (!value) return "Pick a handle.";
  if (value.length < 3) return "Use at least 3 characters.";
  if (!handlePattern.test(value)) return handleHelp;
  return null;
}

// The landing's logo, at the header's own versioned address when it has one.
const logo = () =>
  document
    .querySelector<HTMLImageElement>(".site-logo img")
    ?.getAttribute("src") ?? "/assets/landing/yaparena-logo.png";

// Shown when people hover over, tap or focus either label's info button.
const handleTip =
  "Handles never change, so links to your profile never break. Your username and bio can change anytime in Settings.";
const label = (id: string, text: string, count: string) =>
  `<div class="ps-label-row"><span class="ps-label"><label for="${id}">${text}</label><button type="button" class="ps-info" aria-label="About ${text.toLowerCase()}s" aria-describedby="${id}-tip">i</button><span class="ps-tip" role="tooltip" id="${id}-tip">${handleTip}</span></span><span class="ps-count" ${count} aria-hidden="true">0/${id === "ps-name" ? 80 : 40}</span></div>`;

// The last step: today's "Welcome to the arena", or, with the first-run
// welcome switch on (FIRST_RUN_WELCOME_ENABLED), how YAP Arena works and
// "What brings you here?".
const doneStep = (guide: boolean) =>
  guide
    ? `<section class="ps-step ps-done ps-guide" data-step="done" hidden>
    <div class="ps-hello"><span class="ps-avatar" data-ps-done-avatar></span><h2 tabindex="-1" data-ps-done-title>Welcome</h2></div>
    <p class="ps-eyebrow">${WELCOME_COPY.eyebrow}</p>
    <ul data-ps-how></ul>
    <p class="ps-ask" id="ps-intent-title">${WELCOME_COPY.ask}</p>
    <div class="ps-intents" role="group" aria-labelledby="ps-intent-title"><button class="ps-primary" type="button" data-ps-intent="watch">${WELCOME_COPY.watch}</button><button class="ps-secondary" type="button" data-ps-intent="debate">${WELCOME_COPY.debate}</button></div>
    <button class="ps-look" type="button" data-ps-finish>${WELCOME_COPY.look}</button>
  </section>`
    : `<section class="ps-step ps-done" data-step="done" hidden>
    <div class="living-emblem ps-emblem" data-ps-emblem aria-hidden="true"><canvas class="aura"></canvas><img src="/assets/landing/yaparena-emblem.png" width="2048" height="1715" alt=""><canvas class="bloom"></canvas><canvas class="cores"></canvas></div>
    <h2 tabindex="-1" data-ps-done-title>Welcome to the arena</h2>
    <button class="ps-primary" type="button" data-ps-finish>Start exploring</button>
  </section>`;

// The Noir identity (Decision 0019): the prototype's onboarding after
// sign-in, in the founder's order (2026-12-11): the profile on one screen with
// the age and terms tick, then topic picks that follow the topics in the
// picked categories, then the stash. The prototype's first call is left out.
const PICKS_NEEDED = 3;
const pickable = TOPIC_CATEGORIES.filter(([id]) => id !== "other");
const termsLabel = `<label class="ps-terms"><input type="checkbox" name="acceptTerms" data-ps-terms required><span>I'm 18 or older and I accept the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>`;
const noirSteps = `<section class="ps-step ps-picks" data-step="picks" hidden>
    <h2 class="ps-title" tabindex="-1">What do you argue about?</h2>
    <p class="ps-lead">Pick three or more. It only tunes what you see first.</p>
    <div class="ps-chips" role="group" aria-label="Topics">${pickable.map(([id, name]) => `<button type="button" class="ps-chip" data-ps-pick="${id}" aria-pressed="false">${name}</button>`).join("")}</div>
    <p class="ps-picked" data-ps-picked aria-live="polite"></p>
    <button class="ps-primary" type="button" data-ps-picks-continue>Continue</button>
    <button class="ps-look" type="button" data-ps-picks-skip>Skip</button>
  </section>
  <section class="ps-step ps-in" data-step="in" hidden>
    <h2 class="ps-title" tabindex="-1">You're in.</h2>
    <div class="ps-stash-block" data-ps-stash hidden>
      <p class="ps-lead">Here is your stash to start with.</p>
      <p class="ps-stash"><span class="ps-stash-mark" aria-hidden="true"></span><strong data-ps-balance></strong><span class="ps-stash-note">Yap Coins · play money · no cash value</span></p>
    </div>
    <button class="ps-primary" type="button" data-ps-finish>Start exploring</button>
  </section>`;

/** "2 picked · 1 to go", then "3 picked". */
export function pickedText(count: number) {
  const left = PICKS_NEEDED - count;
  return left > 0 ? `${count} picked · ${left} to go` : `${count} picked`;
}

const template = (
  guide: boolean,
  noir: boolean,
) => `<form class="ps-form" novalidate>
  <div class="ps-brand"><img class="ps-logo" src="${logo()}" width="575" height="151" alt="YAP Arena"></div>
  <div class="ps-progress" role="progressbar" aria-label="Profile setup" aria-valuemin="1" aria-valuemax="${noir ? 3 : 2}" aria-valuenow="1" aria-valuetext="Step 1 of ${noir ? 3 : 2}" data-progress="1"><span></span><span></span>${noir ? "<span></span>" : ""}</div>
  <section class="ps-step" data-step="details">
    <h2 class="ps-title" tabindex="-1">Create your profile</h2>
    <div class="ps-preview" aria-hidden="true">
      <span class="ps-avatar" data-ps-avatar></span>
      <span class="ps-preview-text"><strong data-ps-preview-name>Username</strong><span data-ps-preview-handle>@handle</span></span>
    </div>
    <div class="ps-field">
      ${label("ps-name", "Username", "data-ps-name-count")}
      <input id="ps-name" name="displayName" maxlength="80" autocomplete="nickname" placeholder="How should people call you?" required aria-describedby="ps-name-error ps-name-tip" autofocus>
      <p class="ps-error" id="ps-name-error" hidden></p>
    </div>
    <div class="ps-field">
      ${label("ps-handle", "Handle", "data-ps-handle-count")}
      <div class="ps-handle" data-state="idle"><span class="ps-at" aria-hidden="true">@</span><input id="ps-handle" name="handle" maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="your-handle" required aria-describedby="ps-handle-status ps-handle-tip"><span class="ps-handle-icon" aria-hidden="true"></span></div>
      <p class="ps-status" id="ps-handle-status" aria-live="polite">${handleHelp}</p>
    </div>
    <div class="ps-field" data-ps-avatar-field>
      <p class="ps-status">You can change it anytime in Settings.</p>
      <p class="ps-error" id="ps-avatar-error" role="alert" hidden></p>
    </div>
    ${
      noir
        ? `${termsLabel}
    <p class="ps-form-error" role="alert" data-ps-form-error hidden></p>
    <button class="ps-primary" type="submit" data-ps-claim>Claim my handle</button>
  </section>
  ${noirSteps}`
        : `<button class="ps-primary" type="submit" data-ps-continue>Continue</button>
  </section>
  <section class="ps-step" data-step="confirm" hidden>
    <h2 class="ps-title" tabindex="-1">Confirm your handle</h2>
    <div class="ps-claim"><span class="ps-avatar ps-avatar-large" data-ps-confirm-avatar></span><strong data-ps-confirm-name></strong><span data-ps-confirm-handle></span></div>
    ${termsLabel}
    <p class="ps-form-error" role="alert" data-ps-form-error hidden></p>
    <div class="ps-actions"><button class="ps-secondary" type="button" data-ps-back>Edit</button><button class="ps-primary" type="submit" data-ps-claim>Claim my handle</button></div>
  </section>
  ${doneStep(guide)}`
    }
</form>`;

// Noir: the kit's keys and chips, and the header's lockup in place of the
// logo image.
function noirParts(dialog: HTMLElement) {
  for (const key of dialog.querySelectorAll(".ps-primary"))
    key.className = "btn btn-primary ps-key";
  for (const key of dialog.querySelectorAll(".ps-secondary"))
    key.className = "btn btn-outline ps-key";
  for (const chip of dialog.querySelectorAll(".ps-chip"))
    chip.classList.add("chip");
  // Skip sits in the top bar, as the prototype's does.
  const skip = dialog.querySelector("[data-ps-picks-skip]");
  if (skip) skip.className = "btn btn-outline btn-sm ps-skip";
  const lockup = document.querySelector(".site-header .site-logo");
  const brand = dialog.querySelector<HTMLElement>(".ps-brand");
  if (lockup && brand) {
    brand.replaceChildren(
      ...[...lockup.children].map((part) => part.cloneNode(true)),
    );
    brand.setAttribute("role", "img");
    brand.setAttribute("aria-label", "YAP Arena");
  }
}

// Noir: "Welcome, <first name>" once the onboarding closes, as the
// prototype's toast; announced politely and gone after a few seconds.
function welcomeToast(displayName: string) {
  const toast = document.createElement("p");
  toast.className = "ps-toast";
  toast.setAttribute("role", "status");
  document.body.append(toast);
  // Filled after insertion so screen readers announce it.
  requestAnimationFrame(() => {
    toast.textContent = `Welcome, ${displayName.split(/\s+/)[0]}`;
  });
  window.setTimeout(() => toast.remove(), 3200);
}

let open: Promise<Profile | null> | undefined;

/**
 * Shows the pop-up until the account has a profile. Resolves with the new
 * profile, or null when the page signs out or switches account first.
 */
export function openProfileSetup() {
  open ??= show().finally(() => {
    open = undefined;
  });
  return open;
}

function show() {
  const { promise, resolve } = Promise.withResolvers<Profile | null>();
  const dialog = document.createElement("dialog");
  dialog.className = "profile-setup";
  dialog.setAttribute("aria-label", "Create your profile");
  const noir = document.documentElement.hasAttribute("data-noir");
  // Under Noir the onboarding replaces the first-run guide's last screen.
  const guide =
    !noir && document.documentElement.hasAttribute("data-first-run-welcome");
  if (noir) dialog.classList.add("ps-noir");
  dialog.innerHTML = template(guide, noir);
  if (noir) noirParts(dialog);
  dialog
    .querySelector("[data-ps-how]")
    ?.replaceWith(guideList(WELCOME_LINES, "ps-how"));
  const q = <T extends Element>(selector: string) =>
    dialog.querySelector<T>(selector)!;
  const form = q<HTMLFormElement>(".ps-form");
  const name = q<HTMLInputElement>("#ps-name");
  const nameError = q<HTMLElement>("#ps-name-error");
  const handle = q<HTMLInputElement>("#ps-handle");
  const handleBox = q<HTMLElement>(".ps-handle");
  const handleStatus = q<HTMLElement>("#ps-handle-status");
  const progress = q<HTMLElement>(".ps-progress");
  const continueButton =
    dialog.querySelector<HTMLButtonElement>("[data-ps-continue]");
  const claimButton = q<HTMLButtonElement>("[data-ps-claim]");
  const terms = q<HTMLInputElement>("[data-ps-terms]");
  const formError = q<HTMLElement>("[data-ps-form-error]");
  const avatarError = q<HTMLElement>("#ps-avatar-error");
  const steps = [...dialog.querySelectorAll<HTMLElement>("[data-step]")];

  // Everyone starts on a random Yapper and can pick another.
  let avatarId: AvatarId = randomAvatarId();
  const picker = createAvatarPicker({
    name: "avatarId",
    legend: noir ? "Pick your Yapper" : "Avatar",
    selected: avatarId,
    onChange: (id) => {
      avatarId = id;
      avatarError.hidden = true;
      q<HTMLElement>("[data-ps-avatar]").replaceChildren(avatarImage(id));
    },
  });
  q<HTMLElement>("[data-ps-avatar-field]").prepend(picker.element);
  q<HTMLElement>("[data-ps-avatar]").replaceChildren(avatarImage(avatarId));

  let step = "details";
  let finished = false;
  let handleEdited = false;
  let suggested = "";
  // A handle can be unavailable because it is taken or reserved for staff names.
  let available: { handle: string; value: boolean | null; reserved?: boolean } =
    {
      handle: "",
      value: null,
    };
  const unavailable = (value: string) =>
    available.reserved
      ? `@${value} is reserved. Try another.`
      : `@${value} is taken. Try another.`;
  let timer: number | undefined;
  let check: AbortController | undefined;
  let created: Profile | null = null;

  function goTo(next: "details" | "confirm" | "done" | "picks" | "in") {
    step = next;
    for (const section of steps) section.hidden = section.dataset.step !== next;
    // The bar shows progress without words; the value is announced.
    const total = noir ? 3 : 2;
    const position =
      next === "details" ? 1 : next === "in" ? 3 : next === "done" ? 2 : 2;
    progress.dataset.progress = next === "done" ? "done" : String(position);
    progress.setAttribute("aria-valuenow", String(position));
    progress.setAttribute(
      "aria-valuetext",
      next === "done" ? "Done" : `Step ${position} of ${total}`,
    );
    if (next === "in") void showStash();
    const active = steps.find((section) => section.dataset.step === next)!;
    if (next === "done") welcome();
    if (next === "details") name.focus();
    else
      active.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
  }

  // The welcome screen's emblem comes alive like the landing's; it rests with
  // reduced motion, and the still image stays if it cannot load.
  function welcome() {
    const stage = dialog.querySelector<HTMLElement>("[data-ps-emblem]");
    if (!stage) return;
    const parts = {
      logo: stage.querySelector<HTMLImageElement>("img")!,
      cores: stage.querySelector<HTMLCanvasElement>(".cores")!,
      bloom: stage.querySelector<HTMLCanvasElement>(".bloom")!,
      aura: stage.querySelector<HTMLCanvasElement>(".aura")!,
    };
    void import("./pixel-emblem.js")
      .then(({ createLivingEmblem }) => createLivingEmblem(stage, parts))
      .catch(() => {});
  }

  function setHandleState(
    state: "idle" | "checking" | "available" | "taken" | "invalid",
    message: string,
  ) {
    handleBox.dataset.state = state;
    handleStatus.textContent = message;
    handle.setAttribute(
      "aria-invalid",
      String(state === "taken" || state === "invalid"),
    );
  }

  function render() {
    const displayName = name.value.trim();
    const value = handle.value;
    q<HTMLElement>("[data-ps-preview-name]").textContent =
      displayName || "Username";
    q<HTMLElement>("[data-ps-preview-handle]").textContent =
      `@${value || "handle"}`;
    q<HTMLElement>("[data-ps-name-count]").textContent =
      `${name.value.length}/80`;
    q<HTMLElement>("[data-ps-handle-count]").textContent = `${value.length}/40`;
    const detailsMissing = Boolean(
      !displayName ||
      handleProblem(value) ||
      (available.handle === value && available.value === false),
    );
    if (continueButton) continueButton.disabled = detailsMissing;
    // The server refuses a profile without the age and terms confirmation.
    claimButton.disabled = !terms.checked || (noir && detailsMissing);
  }

  async function checkHandle(value: string) {
    check?.abort();
    const request = (check = new AbortController());
    try {
      const response = await apiFetch(
        `/api/me/handles/${encodeURIComponent(value)}`,
        { cache: "no-store", signal: request.signal, timeout: 8000 },
      );
      if (handle.value !== value) return;
      if (!response.ok) throw new Error("unavailable");
      const body: { available: boolean; reason?: string } =
        await response.json();
      if (handle.value !== value) return;
      available = {
        handle: value,
        value: body.available,
        reserved: body.reason === "reserved",
      };
      if (body.available) setHandleState("available", `@${value} is free.`);
      else if (body.reason === "taken" || body.reason === "reserved")
        setHandleState("taken", unavailable(value));
      else setHandleState("invalid", handleHelp);
    } catch {
      if (handle.value !== value || request.signal.aborted) return;
      available = { handle: value, value: null };
      setHandleState(
        "idle",
        "We couldn't check it right now. You can still continue.",
      );
    }
    render();
  }

  function handleChanged() {
    clearTimeout(timer);
    check?.abort();
    const value = handle.value;
    const problem = handleProblem(value);
    if (problem) {
      available = { handle: value, value: null };
      setHandleState(value ? "invalid" : "idle", value ? problem : handleHelp);
    } else if (available.handle === value && available.value !== null) {
      // Back to a handle already checked: show that answer again.
      setHandleState(
        available.value ? "available" : "taken",
        available.value ? `@${value} is free.` : unavailable(value),
      );
    } else {
      setHandleState("checking", `Checking @${value}…`);
      timer = window.setTimeout(() => void checkHandle(value), 300);
    }
    render();
  }

  function suggest(from: string) {
    const value = normalizeHandle(from).replace(/-+$/, "");
    return value.length >= 3 ? value : "";
  }

  // The username never rewrites the handle: they are separate choices.
  name.addEventListener("input", () => {
    nameError.hidden = true;
    name.removeAttribute("aria-invalid");
    render();
  });
  handle.addEventListener("input", () => {
    handleEdited = true;
    const normalized = normalizeHandle(handle.value);
    if (normalized !== handle.value) {
      const end = handle.selectionEnd ?? normalized.length;
      const removed = handle.value.length - normalized.length;
      handle.value = normalized;
      const caret = Math.max(0, end - removed);
      handle.setSelectionRange(caret, caret);
    }
    handleChanged();
  });

  function showNameError(message: string) {
    nameError.textContent = message;
    nameError.hidden = false;
    name.setAttribute("aria-invalid", "true");
  }

  function detailsReady() {
    const displayName = name.value.trim();
    if (!displayName) {
      showNameError("Enter a username.");
      name.focus();
      return false;
    }
    const problem = handleProblem(handle.value);
    if (problem) {
      setHandleState("invalid", problem);
      handle.focus();
      return false;
    }
    if (available.handle === handle.value && available.value === false) {
      handle.focus();
      return false;
    }
    return true;
  }

  async function claim() {
    claimButton.disabled = true;
    claimButton.textContent = "Claiming…";
    formError.hidden = true;
    try {
      const response = await apiFetch("/api/me/profile", {
        method: "POST",
        json: {
          handle: handle.value,
          displayName: name.value.trim(),
          // Every profile is public (founder, 2026-10-24).
          publicationState: "published",
          avatarId,
          acceptTerms: terms.checked,
        },
        timeout: 15000,
      });
      const body: {
        profile?: Profile;
        error?: string;
        code?: string;
        field?: string;
      } = await response.json().catch(() => ({}));
      if (response.status === 201 && body.profile) {
        created = body.profile;
        if (noir) {
          goTo("picks");
          return;
        }
        q<HTMLElement>("[data-ps-done-title]").textContent = guide
          ? welcomeTitle(created.displayName)
          : `Welcome to the arena, ${created.displayName.split(/\s+/)[0]}`;
        dialog
          .querySelector<HTMLElement>("[data-ps-done-avatar]")
          ?.replaceChildren(avatarImage(avatarId));
        goTo("done");
        return;
      }
      if (response.status === 401) return finish(null);
      if (response.status === 409 && body.code === "profile_exists")
        return finish(await existingProfile());
      if (body.field === "handle") {
        goTo("details");
        available = {
          handle: handle.value,
          value: body.code === "handle_taken" ? false : null,
        };
        setHandleState(
          body.code === "handle_taken" ? "taken" : "invalid",
          body.error ?? handleHelp,
        );
        render();
        handle.focus();
        return;
      }
      if (body.field === "displayName") {
        goTo("details");
        showNameError(body.error ?? "Enter a username.");
        return;
      }
      if (body.field === "avatarId") {
        goTo("details");
        avatarError.textContent = body.error ?? "Choose one of the avatars.";
        avatarError.hidden = false;
        picker.focus();
        return;
      }
      if (body.field === "terms") {
        terms.checked = false;
        terms.focus();
      }
      formError.textContent =
        body.error && response.status !== 500
          ? body.error
          : "We couldn't save your profile. Try again.";
      formError.hidden = false;
    } catch {
      formError.textContent =
        "We couldn't reach YAP Arena. Check your connection and try again.";
      formError.hidden = false;
    } finally {
      claimButton.textContent = "Claim my handle";
      render();
    }
  }

  async function existingProfile() {
    const response = await apiFetch("/api/me/profile", {
      cache: "no-store",
      timeout: 10000,
    }).catch(() => null);
    if (!response?.ok) return null;
    const body: { profile: Profile } = await response.json();
    return body.profile;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (step === "details" && noir) {
      if (!detailsReady()) return;
      if (!terms.checked) {
        terms.focus();
        return;
      }
      void claim();
    } else if (step === "details") {
      if (!detailsReady()) return;
      q<HTMLElement>("[data-ps-confirm-avatar]").replaceChildren(
        avatarImage(avatarId),
      );
      q<HTMLElement>("[data-ps-confirm-name]").textContent = name.value.trim();
      q<HTMLElement>("[data-ps-confirm-handle]").textContent =
        `@${handle.value}`;
      formError.hidden = true;
      goTo("confirm");
    } else if (step === "confirm") {
      // Enter can submit while the claim button waits for the tick.
      if (!terms.checked) {
        terms.focus();
        return;
      }
      void claim();
    }
  });
  dialog
    .querySelector<HTMLButtonElement>("[data-ps-back]")
    ?.addEventListener("click", () => goTo("details"));

  // Noir: topic picks. Continue follows the topics in each picked category
  // through the app's follow feature; a follow that fails is left for later.
  const picks = new Set<string>();
  const pickedLine = dialog.querySelector<HTMLElement>("[data-ps-picked]");
  const picksContinue = dialog.querySelector<HTMLButtonElement>(
    "[data-ps-picks-continue]",
  );
  function renderPicks() {
    if (pickedLine) pickedLine.textContent = pickedText(picks.size);
    if (picksContinue) picksContinue.disabled = picks.size < PICKS_NEEDED;
  }
  for (const chip of dialog.querySelectorAll<HTMLButtonElement>(
    "[data-ps-pick]",
  ))
    chip.addEventListener("click", () => {
      const id = chip.dataset.psPick!;
      if (picks.has(id)) picks.delete(id);
      else picks.add(id);
      chip.setAttribute("aria-pressed", String(picks.has(id)));
      renderPicks();
    });
  picksContinue?.addEventListener("click", () => void followPicks());
  dialog
    .querySelector<HTMLButtonElement>("[data-ps-picks-skip]")
    ?.addEventListener("click", () => goTo("in"));
  async function followPicks() {
    if (!picksContinue || picks.size < PICKS_NEEDED) return;
    picksContinue.disabled = true;
    picksContinue.textContent = "Following…";
    const slugs: string[] = [];
    for (const category of picks) {
      const response = await apiFetch(
        `/api/public/topics?category=${encodeURIComponent(category)}&limit=12`,
        { cache: "no-store", timeout: 10000 },
      ).catch(() => null);
      if (!response?.ok) continue;
      const body: { items?: { slug: string }[] } = await response
        .json()
        .catch(() => ({}));
      for (const topic of body.items ?? []) slugs.push(topic.slug);
    }
    for (const slug of new Set(slugs)) {
      if (finished) return;
      await apiFetch(`/api/me/follows/topics/${encodeURIComponent(slug)}`, {
        method: "PUT",
        timeout: 10000,
      }).catch(() => null);
    }
    picksContinue.textContent = "Continue";
    renderPicks();
    goTo("in");
  }
  renderPicks();

  // Noir: the stash, from the account's own balance; it stays hidden where
  // the site runs without Yap Coins.
  async function showStash() {
    const block = dialog.querySelector<HTMLElement>("[data-ps-stash]");
    const balance = dialog.querySelector<HTMLElement>("[data-ps-balance]");
    if (!block || !balance) return;
    try {
      const read = await readCoins();
      if (read.state !== "ready") return;
      const summary = await claimWelcome(read.summary);
      balance.textContent = formatCoins(spendable(summary.balances));
      block.hidden = false;
    } catch {
      // The header shows the balance when it can; the step stays useful.
    }
  }
  terms.addEventListener("change", () => {
    formError.hidden = true;
    render();
  });
  q<HTMLButtonElement>("[data-ps-finish]").addEventListener("click", () =>
    finish(created),
  );
  // "What brings you here?": Watch debates opens Live, Debate myself the Queue
  // tab (Create while the queue is off).
  for (const button of dialog.querySelectorAll<HTMLButtonElement>(
    "[data-ps-intent]",
  ))
    button.addEventListener("click", () => {
      const path = intentPath(
        button.dataset.psIntent,
        document.documentElement.hasAttribute("data-matchmaking"),
      );
      finish(created);
      if (path) window.location.assign(path);
    });

  // The step is required: Escape does nothing, and a forced close reopens it.
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  dialog.addEventListener("close", () => {
    if (!finished) dialog.showModal();
  });

  function finish(profile: Profile | null) {
    if (finished) return;
    finished = true;
    if (noir && profile) welcomeToast(profile.displayName);
    clearTimeout(timer);
    check?.abort();
    window.removeEventListener("yap:account-changed", ended);
    window.removeEventListener("yap:provider-logout", ended);
    dialog.close();
    dialog.remove();
    resolve(profile);
  }
  const ended = () => finish(null);
  window.addEventListener("yap:account-changed", ended);
  window.addEventListener("yap:provider-logout", ended);

  document.body.append(dialog);
  render();
  dialog.showModal();

  // The sign-in email suggests a first handle.
  void apiFetch("/api/auth/methods", { cache: "no-store", timeout: 10000 })
    .then(async (response) => {
      if (!response.ok || finished) return;
      const body: { methods: { email: string }[] } = await response.json();
      const email = body.methods[0]?.email;
      if (!email || finished) return;
      suggested = suggest(email.split("@")[0] ?? "");
      if (!handleEdited && !name.value && !handle.value && suggested) {
        handle.value = suggested;
        handleChanged();
      }
    })
    .catch(() => {});
  return promise;
}
