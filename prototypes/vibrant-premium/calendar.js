(function () {
  "use strict";

  const calendarElements = Array.from(document.querySelectorAll("[data-slot-calendar]"));
  const ownerPanel = document.querySelector("[data-owner-calendar]");
  if (!calendarElements.length && !ownerPanel) return;

  const config = window.LUXIA_SUPABASE;
  const client = window.LUXIA_SUPABASE_CLIENT || (
    config && window.supabase
      ? window.supabase.createClient(config.url, config.publishableKey)
      : null
  );

  const bookingPanel = document.querySelector("[data-booking-panel]");
  const bookingForm = document.querySelector("[data-booking-form]");
  const bookingLoggedOut = document.querySelector("[data-booking-logged-out]");
  const bookingStatus = document.querySelector("[data-booking-status]");
  const selectedSlotTitle = document.querySelector("[data-selected-slot]");
  const bookingConfirmationNote = document.querySelector("[data-booking-confirmation-note]");
  const bookingAccount = document.querySelector("[data-booking-account]");
  const serviceButtons = Array.from(document.querySelectorAll("[data-service-choice]"));
  const availabilityButton = document.querySelector("[data-check-availability]");
  const ownerAgendaList = document.querySelector("[data-owner-agenda-list]");
  const commandInput = document.querySelector("[data-owner-command]");
  const commandStatus = document.querySelector("[data-owner-command-status]");
  const voiceButton = document.querySelector("[data-voice-start]");
  const applyCommandButton = document.querySelector("[data-command-apply]");
  const assistantKeyButton = document.querySelector("[data-assistant-key-create]");
  const assistantKeyStatus = document.querySelector("[data-assistant-key-status]");
  const assistantCredential = document.querySelector("[data-assistant-credential]");
  const assistantEndpoint = document.querySelector("[data-assistant-endpoint]");
  const assistantToken = document.querySelector("[data-assistant-token]");
  const googleCalendarForm = document.querySelector("[data-google-calendar-form]");
  const googleCalendarFeed = document.querySelector("[data-google-calendar-feed]");
  const googleCalendarConnect = document.querySelector("[data-google-calendar-connect]");
  const googleCalendarSync = document.querySelector("[data-google-calendar-sync]");
  const googleCalendarDisconnect = document.querySelector("[data-google-calendar-disconnect]");
  const googleCalendarStatus = document.querySelector("[data-google-calendar-status]");
  const confirmationCard = document.querySelector("[data-booking-confirmation]");
  const confirmationForm = document.querySelector("[data-booking-confirmation-form]");
  const confirmationSummary = document.querySelector("[data-confirmation-summary]");
  const confirmationStatus = document.querySelector("[data-booking-confirmation-status]");
  const timeZone = "Europe/Brussels";
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthLookup = Object.fromEntries(monthNames.map((name, index) => [name.toLowerCase(), index]));
  const state = {
    user: null,
    isOwner: false,
    selectedSlot: null,
    slots: new Map(),
    calendars: new Map(),
    selectedService: "consultation"
  };

  const datePartsFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const longDateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
  const dayDateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });
  const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit"
  });

  function setStatus(node, message, type) {
    if (!node) return;
    node.textContent = message;
    node.dataset.type = type || "info";
    node.hidden = false;
  }

  function clearStatus(node) {
    if (!node) return;
    node.textContent = "";
    node.hidden = true;
    delete node.dataset.type;
  }

  function bytesToBase64Url(bytes) {
    let binary = "";
    bytes.forEach((value) => { binary += String.fromCharCode(value); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  async function sha256Hex(value) {
    const encoded = new TextEncoder().encode(value);
    const hash = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function createAssistantCredential() {
    if (!state.isOwner || !state.user) {
      setStatus(assistantKeyStatus, "Owner access is required.", "error");
      return;
    }
    if (!window.crypto || !window.crypto.subtle) {
      setStatus(assistantKeyStatus, "This browser cannot securely create a voice key.", "error");
      return;
    }

    assistantKeyButton.disabled = true;
    setStatus(assistantKeyStatus, "Creating your private voice key...", "info");
    const secretBytes = new Uint8Array(32);
    window.crypto.getRandomValues(secretBytes);
    const rawToken = `luxia_voice_${bytesToBase64Url(secretBytes)}`;
    const tokenHash = await sha256Hex(rawToken);
    const { error } = await client.rpc("register_voice_calendar_token", {
      p_token_hash: tokenHash,
      p_label: "Siri"
    });
    assistantKeyButton.disabled = false;

    if (error) {
      setStatus(assistantKeyStatus, error.message || "The private voice key could not be created.", "error");
      return;
    }

    assistantEndpoint.value = `${window.location.origin}/api/voice-calendar`;
    assistantToken.value = rawToken;
    assistantCredential.hidden = false;
    assistantKeyButton.textContent = "Replace private voice key";
    setStatus(assistantKeyStatus, "Private voice access is ready. Save the key in your Shortcut now.", "success");
  }

  async function copyAssistantValue(field, successMessage) {
    if (!field || !field.value) {
      setStatus(assistantKeyStatus, "Create a private voice key first.", "error");
      return;
    }
    try {
      await navigator.clipboard.writeText(field.value);
      setStatus(assistantKeyStatus, successMessage, "success");
    } catch (error) {
      field.focus();
      field.select();
      setStatus(assistantKeyStatus, "The value is selected. Choose Copy on your device.", "info");
    }
  }

  async function triggerGoogleCalendarSync(announce) {
    if (!config || !config.url || !config.publishableKey) return null;
    if (announce) setStatus(googleCalendarStatus, "Synchronizing Google Calendar...", "info");

    try {
      const { data } = await client.auth.getSession();
      const accessToken = data.session ? data.session.access_token : config.publishableKey;
      const request = await fetch(`${config.url}/functions/v1/google-calendar-sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": config.publishableKey,
          "Authorization": `Bearer ${accessToken}`
        },
        body: "{}"
      });
      const result = await request.json().catch(() => ({}));
      if (!request.ok) {
        throw new Error(result.message || "Google Calendar could not be synchronized.");
      }
      if (announce) {
        const message = result.status === "synchronized"
          ? `Google Calendar synchronized. ${result.imported_events || 0} Luxia event(s) found.`
          : "Synchronization is already up to date.";
        setStatus(googleCalendarStatus, message, "success");
      }
      return result;
    } catch (error) {
      if (announce) {
        setStatus(googleCalendarStatus, error.message || "Google Calendar could not be synchronized.", "error");
      }
      return null;
    }
  }

  function formatSyncDate(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : longDateFormatter.format(date);
  }

  async function loadGoogleCalendarStatus() {
    if (!state.isOwner || !googleCalendarStatus) return;
    const { data, error } = await client.rpc("get_google_calendar_status");
    if (error) {
      setStatus(googleCalendarStatus, error.message || "Google Calendar status is unavailable.", "error");
      return;
    }

    const configured = Boolean(data && data.configured && data.enabled);
    if (googleCalendarDisconnect) googleCalendarDisconnect.hidden = !configured;
    if (googleCalendarConnect) {
      googleCalendarConnect.textContent = configured ? "Replace calendar connection" : "Connect calendar";
    }

    if (!configured) {
      setStatus(googleCalendarStatus, "Google Calendar is not connected yet.", "info");
    } else if (data.last_error) {
      setStatus(googleCalendarStatus, `Connected, but the last synchronization needs attention: ${data.last_error}`, "error");
    } else if (data.last_synced_at) {
      setStatus(googleCalendarStatus, `Connected and synchronized. Last update: ${formatSyncDate(data.last_synced_at)}.`, "success");
    } else {
      setStatus(googleCalendarStatus, "Google Calendar is connected and waiting for its first synchronization.", "success");
    }
  }

  async function connectGoogleCalendar(event) {
    event.preventDefault();
    if (!state.isOwner || !googleCalendarFeed) {
      setStatus(googleCalendarStatus, "Owner access is required.", "error");
      return;
    }

    const feedUrl = String(googleCalendarFeed.value || "").trim();
    if (!feedUrl) {
      setStatus(googleCalendarStatus, "Paste the secret Google Calendar iCal address.", "error");
      return;
    }

    googleCalendarConnect.disabled = true;
    setStatus(googleCalendarStatus, "Connecting Google Calendar...", "info");
    const { error } = await client.rpc("configure_google_calendar_feed", {
      p_feed_url: feedUrl
    });
    googleCalendarConnect.disabled = false;

    if (error) {
      setStatus(googleCalendarStatus, error.message || "Google Calendar could not be connected.", "error");
      return;
    }

    googleCalendarFeed.value = "";
    await triggerGoogleCalendarSync(true);
    await Promise.all([loadGoogleCalendarStatus(), loadAllCalendars(), loadOwnerAgenda()]);
  }

  async function disconnectGoogleCalendar() {
    if (!state.isOwner) {
      setStatus(googleCalendarStatus, "Owner access is required.", "error");
      return;
    }
    if (!window.confirm("Disconnect Google Calendar and remove its unbooked future slots from Luxia?")) return;

    googleCalendarDisconnect.disabled = true;
    setStatus(googleCalendarStatus, "Disconnecting Google Calendar...", "info");
    const { error } = await client.rpc("disable_google_calendar_feed");
    googleCalendarDisconnect.disabled = false;
    if (error) {
      setStatus(googleCalendarStatus, error.message || "Google Calendar could not be disconnected.", "error");
      return;
    }

    await Promise.all([loadGoogleCalendarStatus(), loadAllCalendars(), loadOwnerAgenda()]);
  }

  async function synchronizeAndReload(announce) {
    await triggerGoogleCalendarSync(Boolean(announce));
    await loadAllCalendars();
    if (state.isOwner) {
      await Promise.all([loadOwnerAgenda(), loadGoogleCalendarStatus()]);
    }
  }

  function partsInBrussels(date) {
    const values = {};
    datePartsFormatter.formatToParts(date).forEach((part) => {
      if (part.type !== "literal") values[part.type] = Number(part.value);
    });
    return values;
  }

  function brusselsDateToUtc(year, monthIndex, day, hour, minute) {
    const target = Date.UTC(year, monthIndex, day, hour || 0, minute || 0, 0);
    let guess = target;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const actualParts = partsInBrussels(new Date(guess));
      const actual = Date.UTC(
        actualParts.year,
        actualParts.month - 1,
        actualParts.day,
        actualParts.hour,
        actualParts.minute,
        actualParts.second
      );
      guess += target - actual;
    }

    return new Date(guess);
  }

  function dateKey(year, monthIndex, day) {
    return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function dateKeyForInstant(value) {
    const parts = partsInBrussels(new Date(value));
    return dateKey(parts.year, parts.month - 1, parts.day);
  }

  function monthSerial(year, monthIndex) {
    return year * 12 + monthIndex;
  }

  function shiftedMonth(year, monthIndex, amount) {
    const value = monthSerial(year, monthIndex) + amount;
    return { year: Math.floor(value / 12), monthIndex: ((value % 12) + 12) % 12 };
  }

  function formatSlot(slot) {
    const duration = slot.duration_minutes === 20 ? "20-minute consultation" : "1-hour session";
    return `${longDateFormatter.format(new Date(slot.starts_at))} · ${duration}`;
  }

  function formatSlotTimeRange(slot) {
    const sessionLabel = slot.duration_minutes === 20 ? "20-minute consultation" : "1-hour session";
    const startTime = timeFormatter.format(new Date(slot.starts_at));
    const endTime = timeFormatter.format(new Date(slot.ends_at));
    return `${startTime} - ${endTime} · ${sessionLabel}`;
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function renderCalendar(calendarElement, slots, year, monthIndex) {
    const grid = calendarElement.querySelector("[data-calendar-grid]");
    const title = calendarElement.querySelector("[data-calendar-title]");
    const status = calendarElement.querySelector("[data-calendar-status]");
    const previous = calendarElement.querySelector("[data-calendar-previous]");
    const times = calendarElement.querySelector("[data-calendar-times]");
    const nowParts = partsInBrussels(new Date());
    const currentSerial = monthSerial(nowParts.year, nowParts.month - 1);
    const viewedSerial = monthSerial(year, monthIndex);
    const slotMap = new Map();

    const now = new Date();
    const futureSlots = slots.filter((slot) => new Date(slot.starts_at) > now);

    futureSlots.forEach((slot) => {
      state.slots.set(slot.id, slot);
      const key = dateKeyForInstant(slot.starts_at);
      if (!slotMap.has(key)) slotMap.set(key, []);
      slotMap.get(key).push(slot);
    });

    title.textContent = `${monthNames[monthIndex]} ${year}`;
    previous.disabled = viewedSerial <= currentSerial;
    grid.replaceChildren();
    if (times) times.replaceChildren(createElement("p", "calendar-times-empty", "Select a date to see its free hours."));

    const firstWeekday = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    for (let index = 0; index < firstWeekday; index += 1) {
      const spacer = createElement("span", "slot-calendar-spacer");
      spacer.setAttribute("aria-hidden", "true");
      grid.append(spacer);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = dateKey(year, monthIndex, day);
      const daySlots = (slotMap.get(key) || []).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
      const cell = createElement("button", "slot-calendar-day");
      cell.type = "button";
      cell.disabled = !daySlots.length;
      cell.dataset.date = key;
      const dayNumber = createElement("span", "slot-calendar-day-number", String(day));
      cell.append(dayNumber);
      if (key === dateKey(nowParts.year, nowParts.month - 1, nowParts.day)) cell.classList.add("is-today");
      if (daySlots.length) cell.classList.add("has-slots");

      if (daySlots.length) {
        cell.setAttribute("aria-label", `${daySlots.length} available ${daySlots.length === 1 ? "time" : "times"} on ${day} ${monthNames[monthIndex]}`);
        cell.addEventListener("click", () => {
          grid.querySelectorAll(".is-selected").forEach((node) => node.classList.remove("is-selected"));
          cell.classList.add("is-selected");
          if (!times) return;
          times.replaceChildren();
          times.append(createElement("h3", "calendar-times-title", `${day} ${monthNames[monthIndex]} — available hours`));
          const list = createElement("div", "calendar-time-list");
          daySlots.forEach((slot) => {
            const button = createElement("button", "slot-time-button", formatSlotTimeRange(slot));
            button.type = "button";
            button.dataset.slotId = slot.id;
            button.setAttribute("aria-label", `Choose ${formatSlot(slot)}`);
            button.addEventListener("click", () => selectSlot(slot));
            list.append(button);
          });
          times.append(list);
        });
      }
      grid.append(cell);
    }

    while (grid.children.length % 7 !== 0) {
      const spacer = createElement("span", "slot-calendar-spacer");
      spacer.setAttribute("aria-hidden", "true");
      grid.append(spacer);
    }

    status.textContent = futureSlots.length
      ? `${futureSlots.length} available ${futureSlots.length === 1 ? "time" : "times"} in ${monthNames[monthIndex]}.`
      : `No available times have been published for ${monthNames[monthIndex]} yet.`;
  }

  async function loadCalendar(calendarElement) {
    const calendarState = state.calendars.get(calendarElement);
    const status = calendarElement.querySelector("[data-calendar-status]");
    const start = brusselsDateToUtc(calendarState.year, calendarState.monthIndex, 1, 0, 0);
    const next = shiftedMonth(calendarState.year, calendarState.monthIndex, 1);
    const end = brusselsDateToUtc(next.year, next.monthIndex, 1, 0, 0);
    status.textContent = "Loading available times...";

    const { data, error } = await client
      .from("consultation_slots")
      .select("id, slot_type, duration_minutes, starts_at, ends_at, status")
      .eq("slot_type", calendarElement.dataset.slotType)
      .eq("status", "available")
      .gt("starts_at", new Date().toISOString())
      .gte("starts_at", start.toISOString())
      .lt("starts_at", end.toISOString())
      .order("starts_at", { ascending: true });

    if (error) {
      status.textContent = "The calendar could not be loaded. Please refresh the page and try again.";
      status.dataset.type = "error";
      return;
    }

    delete status.dataset.type;
    renderCalendar(calendarElement, data || [], calendarState.year, calendarState.monthIndex);
  }

  async function loadAllCalendars() {
    state.slots.clear();
    await Promise.all(calendarElements.map((calendarElement) => loadCalendar(calendarElement)));
  }

  function renderBookingIdentity() {
    if (!bookingPanel || !state.selectedSlot) return;
    bookingPanel.hidden = false;
    selectedSlotTitle.textContent = formatSlot(state.selectedSlot);
    if (bookingConfirmationNote) {
      bookingConfirmationNote.textContent = state.selectedSlot.slot_type === "coaching"
        ? "Your 1-hour session is confirmed after you press the confirmation button and successfully complete the payment."
        : "Your reservation is confirmed after you press the confirmation button and the owner explicitly approves your request through the confirmation email.";
    }
    bookingLoggedOut.hidden = Boolean(state.user);
    bookingForm.hidden = !state.user;

    if (!state.user) return;
    const metadata = state.user.user_metadata || {};
    const fullName = [metadata.first_name, metadata.last_name].filter(Boolean).join(" ") || "Luxia client";
    const phone = state.user.phone || metadata.phone || "";
    bookingAccount.textContent = `Booking as ${fullName} · ${state.user.email || "verified account"} · ${phone || "Phone number unavailable"}`;
    clearStatus(bookingStatus);
  }

  function selectSlot(slot) {
    state.selectedSlot = slot;
    renderBookingIdentity();
    bookingPanel.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function initializeAuth() {
    const { data: sessionData } = await client.auth.getSession();
    let user = sessionData.session && sessionData.session.user;

    if (sessionData.session) {
      const { data: refreshed } = await client.auth.refreshSession();
      user = refreshed.user || (refreshed.session && refreshed.session.user) || user;
    }

    state.user = user || null;
    state.isOwner = Boolean(state.user && state.user.app_metadata && state.user.app_metadata.luxia_role === "owner");
    if (ownerPanel) ownerPanel.hidden = !state.isOwner;
    renderBookingIdentity();
    if (state.isOwner) {
      await Promise.all([loadOwnerAgenda(), loadGoogleCalendarStatus(), loadBookingConfirmation()]);
    }
  }

  async function submitBooking(event) {
    event.preventDefault();
    if (!state.selectedSlot || !state.user) return;
    const submitButton = bookingForm.querySelector('button[type="submit"]');
    const formData = new FormData(bookingForm);
    const legalConsent = formData.get("legal_consent") === "on";
    if (!bookingForm.checkValidity() || !legalConsent) {
      bookingForm.reportValidity();
      setStatus(bookingStatus, "Please accept the Terms and Conditions and Cancellation Policy before booking.", "error");
      return;
    }
    submitButton.disabled = true;
    setStatus(bookingStatus, "Confirming your booking...", "info");

    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session && sessionData.session.access_token;
    let result;

    try {
      const bookingResponse = await fetch("/api/book-consultation", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken || ""}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          slotId: state.selectedSlot.id,
          preferredContact: String(formData.get("preferred_contact") || "email"),
          message: String(formData.get("message") || "").trim() || null,
          legalConsent,
          legalPolicyVersion: "2026-09-29"
        })
      });
      result = await bookingResponse.json().catch(() => ({}));
      if (!bookingResponse.ok) throw new Error(result.error || "This booking could not be completed.");
    } catch (error) {
      submitButton.disabled = false;
      setStatus(bookingStatus, error.message || "This booking could not be completed.", "error");
      await loadAllCalendars();
      return;
    }

    if (result.paymentRequired && result.checkoutUrl) {
      setStatus(bookingStatus, "Your time is reserved for 15 minutes. Opening secure payment…", "info");
      window.location.assign(result.checkoutUrl);
      return;
    }

    submitButton.disabled = false;

    const confirmed = state.selectedSlot;
    state.selectedSlot = null;
    selectedSlotTitle.textContent = `Request submitted: ${formatSlot(confirmed)}`;
    if (bookingConfirmationNote) {
      bookingConfirmationNote.textContent = "Your request has been sent. The reservation will be confirmed after the owner explicitly approves it through the confirmation email.";
    }
    bookingForm.hidden = true;
    bookingLoggedOut.hidden = true;
    const confirmationMessage = result.notificationSent === false
      ? "Your booking request has been added to your Client space, but the owner email could not be sent automatically. Please contact Luxia before considering the reservation confirmed."
      : "Your booking request has been added to your Client space. The owner has been notified and must explicitly confirm it.";
    setStatus(bookingStatus, confirmationMessage, result.notificationSent === false ? "error" : "success");
    await loadAllCalendars();
    if (state.isOwner) await loadOwnerAgenda();
  }

  function agendaEntry(slot, booking) {
    const article = createElement("article", "owner-agenda-item");
    const heading = createElement("div", "owner-agenda-item-heading");
    const title = createElement("strong", "", shortDateFormatter.format(new Date(slot.starts_at)));
    title.setAttribute('data-luxia-date', new Date(slot.starts_at).toISOString());
    const badge = createElement("span", `slot-status slot-status-${slot.status}`, slot.status);
    heading.append(title, badge);
    article.append(heading);
    article.append(createElement("p", "", slot.slot_type === "consultation" ? "20-minute consultation" : "60-minute coaching session"));
    if (booking) {
      article.append(createElement("p", "owner-booking-client", `${booking.client_name || "Client"} · ${booking.client_email || "No email"}`));
      if (booking.client_phone) article.append(createElement("p", "", booking.client_phone));
      if (!booking.meeting_url) {
        const confirmButton = createElement("button", "owner-confirm-booking", "Confirm");
        confirmButton.type = "button";
        confirmButton.addEventListener("click", async () => {
          const url = new URL(window.location.href);
          url.searchParams.set("booking", booking.id);
          window.history.replaceState({}, "", url);
          await loadBookingConfirmation();
          confirmationCard?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        article.append(confirmButton);
      } else {
        const enterLink = createElement("a", "owner-enter-session", "Enter private session");
        enterLink.href = booking.meeting_url;
        enterLink.target = "_blank";
        enterLink.rel = "noreferrer";
        article.append(enterLink);
      }
    }
    return article;
  }

  async function loadOwnerAgenda() {
    if (!state.isOwner || !ownerAgendaList) return;
    ownerAgendaList.replaceChildren(createElement("p", "", "Loading your calendar..."));
    const nowIso = new Date().toISOString();
    const [{ data: slots, error: slotError }, { data: bookings, error: bookingError }] = await Promise.all([
      client.from("consultation_slots").select("id, slot_type, duration_minutes, starts_at, ends_at, status").gt("ends_at", nowIso).order("starts_at", { ascending: true }).limit(80),
      client.from("bookings").select("id, slot_id, client_name, client_email, client_phone, preferred_contact, status, meeting_url").gt("ends_at", nowIso).order("starts_at", { ascending: true }).limit(80)
    ]);

    if (slotError || bookingError) {
      ownerAgendaList.replaceChildren(createElement("p", "", "The owner calendar could not be loaded."));
      return;
    }

    const bookingBySlot = new Map((bookings || []).map((booking) => [booking.slot_id, booking]));
    ownerAgendaList.replaceChildren();
    if (!slots || !slots.length) {
      ownerAgendaList.append(createElement("p", "", "No upcoming slots yet. Add the first one with a voice command."));
      return;
    }
    slots.forEach((slot) => ownerAgendaList.append(agendaEntry(slot, bookingBySlot.get(slot.id))));
  }

  async function loadBookingConfirmation() {
    if (!state.isOwner || !confirmationCard || !confirmationForm) return;
    const bookingId = new URLSearchParams(window.location.search).get("booking");
    if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) return;

    confirmationCard.hidden = false;
    confirmationForm.hidden = false;
    clearStatus(confirmationStatus);
    const { data: booking, error } = await client
      .from("bookings")
      .select("id, session_type, starts_at, ends_at, client_name, client_email, meeting_url")
      .eq("id", bookingId)
      .single();

    if (error || !booking) {
      confirmationForm.hidden = true;
      setStatus(confirmationStatus, "This booking could not be found or is no longer available.", "error");
      return;
    }

    const label = booking.session_type === "coaching" ? "1 hour coaching" : "20 minute consultation";
    confirmationSummary.textContent = `${label} with ${booking.client_name || booking.client_email || "the client"} on ${longDateFormatter.format(new Date(booking.starts_at))}.`;
    if (booking.meeting_url) {
      setStatus(confirmationStatus, "This booking already has a private Zoom session.", "success");
      confirmationForm.hidden = true;
    }
    confirmationForm.dataset.bookingId = booking.id;
  }

  async function confirmBooking(event) {
    event.preventDefault();
    if (!state.isOwner || !confirmationForm) return;
    const submitButton = confirmationForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    setStatus(confirmationStatus, "Creating the private Zoom meeting...", "info");
    const { data: sessionData } = await client.auth.getSession();
    let result;
    let error;
    try {
      const response = await fetch("/api/confirm-booking", {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionData.session && sessionData.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: confirmationForm.dataset.bookingId })
      });
      result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "The Zoom meeting could not be created.");
    } catch (requestError) {
      error = requestError;
    }
    submitButton.disabled = false;

    if (error || !result) {
      setStatus(confirmationStatus, (error && error.message) || "The booking could not be confirmed.", "error");
      return;
    }
    confirmationForm.hidden = true;
    setStatus(confirmationStatus, "Booking confirmed. The private Zoom session is now visible in the client's space.", "success");
    await loadOwnerAgenda();
  }

  function addCalendarDays(parts, amount) {
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + amount));
    return { year: date.getUTCFullYear(), monthIndex: date.getUTCMonth(), day: date.getUTCDate() };
  }

  function parseVoiceCommand(rawCommand) {
    if (window.LuxiaI18n?.language === 'pl') {
      const words = {dodaj:'add',usun:'remove',wszystkie:'all',wszystkich:'all',kazda:'every',kazde:'every',konsultacje:'consultations',konsultacji:'consultations',sesje:'sessions',sesji:'sessions',jutro:'tomorrow',dzis:'today',dzisiaj:'today',o:'at',coachingu:'coaching',godzinna:'one hour',godzinny:'one hour',godzinne:'one hour',styczen:'January',stycznia:'January',luty:'February',lutego:'February',marzec:'March',marca:'March',kwiecien:'April',kwietnia:'April',maj:'May',maja:'May',czerwiec:'June',czerwca:'June',lipiec:'July',lipca:'July',sierpien:'August',sierpnia:'August',wrzesien:'September',wrzesnia:'September',pazdziernik:'October',pazdziernika:'October',listopad:'November',listopada:'November',grudzien:'December',grudnia:'December'};
      rawCommand = rawCommand.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/\b(?:1|jedna) godzine?\b/g,'one hour').replace(/\b[a-z]+\b/g, word => words[word] || word);
    }
    if (window.LuxiaI18n?.language === 'nl') {
      const words = {'voeg':'add','toevoegen':'add','verwijder':'remove','verwijderen':'remove','alle':'all','elke':'every','sessies':'sessions','consultaties':'consultations','morgen':'tomorrow','vandaag':'today','om':'at','een uur':'one hour','1 uur':'1 hour','januari':'January','februari':'February','maart':'March','april':'April','mei':'May','juni':'June','juli':'July','augustus':'August','september':'September','oktober':'October','november':'November','december':'December'};
      rawCommand = rawCommand.toLowerCase().replace(/\b(een uur|1 uur|toevoegen|verwijderen|voeg|verwijder|alle|elke|sessies|consultaties|morgen|vandaag|om|januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\b/g, word => words[word]);
    }
    const command = rawCommand
      .toLowerCase()
      .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
      .replace(/[,.]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const addAction = /\b(add|create|open|publish|make available)\b/.test(command);
    const removeAction = /\b(remove|delete|cancel|close)\b/.test(command);
    if (!addAction && !removeAction) throw new Error("Start the command with add or remove.");

    const now = new Date();
    const nowParts = partsInBrussels(now);
    let dateParts;
    if (/\btomorrow\b/.test(command)) {
      dateParts = addCalendarDays(nowParts, 1);
    } else if (/\btoday\b/.test(command)) {
      dateParts = { year: nowParts.year, monthIndex: nowParts.month - 1, day: nowParts.day };
    } else {
      const isoDate = command.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
      const monthFirst = command.match(new RegExp(`\\b(${monthNames.join("|")})\\s+(\\d{1,2})(?:\\s+(20\\d{2}))?\\b`, "i"));
      const dayFirst = command.match(new RegExp(`\\b(\\d{1,2})\\s+(${monthNames.join("|")})(?:\\s+(20\\d{2}))?\\b`, "i"));
      if (isoDate) {
        dateParts = { year: Number(isoDate[1]), monthIndex: Number(isoDate[2]) - 1, day: Number(isoDate[3]) };
      } else if (monthFirst) {
        dateParts = { year: Number(monthFirst[3] || nowParts.year), monthIndex: monthLookup[monthFirst[1].toLowerCase()], day: Number(monthFirst[2]) };
      } else if (dayFirst) {
        dateParts = { year: Number(dayFirst[3] || nowParts.year), monthIndex: monthLookup[dayFirst[2].toLowerCase()], day: Number(dayFirst[1]) };
      } else {
        throw new Error("Say a date such as tomorrow or August 18.");
      }
    }

    const isCoaching = /\b(60|one hour|1 hour|coaching)\b/.test(command);
    const isConsultation = /\b(20|consultation|consultations)\b/.test(command);
    const bulkRemove = removeAction && /\b(all|every)\b/.test(command);
    if (bulkRemove) {
      if (!isCoaching && !isConsultation) throw new Error("For bulk removal, say 20 minute consultations or one hour coaching sessions.");
      let dayStart = brusselsDateToUtc(dateParts.year, dateParts.monthIndex, dateParts.day, 0, 0);
      let nextParts = addCalendarDays({ year: dateParts.year, month: dateParts.monthIndex + 1, day: dateParts.day }, 1);
      let dayEnd = brusselsDateToUtc(nextParts.year, nextParts.monthIndex, nextParts.day, 0, 0);
      if (!/\b(20\d{2})\b/.test(command) && dayEnd <= now && !/\b(today|tomorrow)\b/.test(command)) {
        dayStart = brusselsDateToUtc(dateParts.year + 1, dateParts.monthIndex, dateParts.day, 0, 0);
        nextParts = addCalendarDays({ year: dateParts.year + 1, month: dateParts.monthIndex + 1, day: dateParts.day }, 1);
        dayEnd = brusselsDateToUtc(nextParts.year, nextParts.monthIndex, nextParts.day, 0, 0);
      }
      return {
        action: "remove",
        bulk: true,
        start: dayStart,
        dayEnd,
        duration: isCoaching ? 60 : 20,
        slotType: isCoaching ? "coaching" : "consultation"
      };
    }

    const timePattern = /\b(?:(?:at|for)\s+)(\d{1,2})(?:[:](\d{2}))?\s*(am|pm)?\b/g;
    const timeMatches = [...command.matchAll(timePattern)];
    if (!timeMatches.length) throw new Error("Say a time such as at 10 AM or at 14:30.");
    const starts = timeMatches.map((timeMatch) => {
      let hour = Number(timeMatch[1]);
      const minute = Number(timeMatch[2] || 0);
      const meridiem = timeMatch[3];
      if (meridiem === "pm" && hour < 12) hour += 12;
      if (meridiem === "am" && hour === 12) hour = 0;
      if (hour > 23 || minute > 59) throw new Error("The spoken time is not valid.");
      let start = brusselsDateToUtc(dateParts.year, dateParts.monthIndex, dateParts.day, hour, minute);
      if (!/\b(20\d{2})\b/.test(command) && start < now && !/\b(today|tomorrow)\b/.test(command)) {
        start = brusselsDateToUtc(dateParts.year + 1, dateParts.monthIndex, dateParts.day, hour, minute);
      }
      if (addAction && start <= now) throw new Error("New availability must be in the future.");
      return start;
    });
    if (new Set(starts.map((start) => start.toISOString())).size !== starts.length) {
      throw new Error("The command contains the same time more than once.");
    }

    return {
      action: addAction ? "add" : "remove",
      start: starts[0],
      starts,
      duration: isCoaching ? 60 : 20,
      slotType: isCoaching ? "coaching" : "consultation"
    };
  }

  async function applyOwnerCommand() {
    if (!state.isOwner || !state.user) {
      setStatus(commandStatus, "Owner access is required.", "error");
      return;
    }
    let parsed;
    try {
      parsed = parseVoiceCommand(String(commandInput.value || ""));
    } catch (error) {
      setStatus(commandStatus, error.message, "error");
      return;
    }

    applyCommandButton.disabled = true;
    const bulkLabel = parsed.duration === 60 ? "1-hour coaching sessions" : "20-minute consultations";
    setStatus(commandStatus, parsed.bulk
      ? `Checking available ${bulkLabel} on ${dayDateFormatter.format(parsed.start)}...`
      : parsed.action === "add" && parsed.starts.length > 1
        ? `Adding ${parsed.starts.length} ${bulkLabel}...`
      : `${parsed.action === "add" ? "Adding" : "Removing"} ${longDateFormatter.format(parsed.start)}...`, "info");
    let error;
    let removedCount = 0;
    if (parsed.action === "add") {
      const slotsToAdd = parsed.starts.map((start) => ({
        slot_type: parsed.slotType,
        duration_minutes: parsed.duration,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + parsed.duration * 60000).toISOString(),
        status: "available",
        created_by: state.user.id
      }));
      ({ error } = await client.from("consultation_slots").insert(slotsToAdd));
    } else if (parsed.bulk) {
      const { data: matchingSlots, error: findError } = await client
        .from("consultation_slots")
        .select("id")
        .eq("status", "available")
        .eq("slot_type", parsed.slotType)
        .eq("duration_minutes", parsed.duration)
        .gte("starts_at", parsed.start.toISOString())
        .lt("starts_at", parsed.dayEnd.toISOString())
        .order("starts_at", { ascending: true });
      if (findError) {
        error = findError;
      } else if (!matchingSlots || !matchingSlots.length) {
        error = { message: `No available ${bulkLabel} were found on ${dayDateFormatter.format(parsed.start)}.` };
      } else {
        const { data: removedSlots, error: deleteError } = await client
          .from("consultation_slots")
          .delete()
          .in("id", matchingSlots.map((slot) => slot.id))
          .eq("status", "available")
          .select("id");
        error = deleteError;
        removedCount = removedSlots ? removedSlots.length : 0;
      }
    } else {
      const from = new Date(parsed.start.getTime() - 60000).toISOString();
      const to = new Date(parsed.start.getTime() + 60000).toISOString();
      const { data: matchingSlot, error: findError } = await client
        .from("consultation_slots")
        .select("id")
        .eq("status", "available")
        .gte("starts_at", from)
        .lte("starts_at", to)
        .limit(1)
        .maybeSingle();
      if (findError) {
        error = findError;
      } else if (!matchingSlot) {
        error = { message: "No free slot was found at that date and time." };
      } else {
        ({ error } = await client.from("consultation_slots").delete().eq("id", matchingSlot.id).eq("status", "available"));
      }
    }
    applyCommandButton.disabled = false;

    if (error) {
      const message = error.code === "23P01"
        ? "That time overlaps another published or booked slot."
        : error.message || "The calendar could not be changed.";
      setStatus(commandStatus, message, "error");
      return;
    }

    setStatus(commandStatus, parsed.bulk
      ? `Removed ${removedCount} available ${bulkLabel} on ${dayDateFormatter.format(parsed.start)}.`
      : parsed.action === "add" && parsed.starts.length > 1
        ? `Calendar updated: ${parsed.starts.length} ${bulkLabel} added for ${dayDateFormatter.format(parsed.start)}.`
        : `Calendar updated: ${longDateFormatter.format(parsed.start)}.`, "success");
    commandInput.value = "";
    await Promise.all([loadAllCalendars(), loadOwnerAgenda()]);
  }

  function initializeVoiceRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!voiceButton) return;
    if (!Recognition) {
      voiceButton.disabled = true;
      voiceButton.textContent = "Voice recognition is not supported here — type the command below";
      return;
    }

    const recognition = new Recognition();
    recognition.lang = "en-GB";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    voiceButton.addEventListener("click", () => {
      recognition.lang = window.LuxiaI18n?.locale || 'en-GB';
      recognition.start();
    });
    recognition.onstart = () => {
      voiceButton.disabled = true;
      setStatus(commandStatus, "Listening...", "info");
    };
    recognition.onresult = (event) => {
      commandInput.value = event.results[0][0].transcript;
      setStatus(commandStatus, "Command recognized. Review it, then tap Apply command.", "success");
    };
    recognition.onerror = (event) => setStatus(commandStatus, `Voice recognition could not continue: ${event.error}.`, "error");
    recognition.onend = () => { voiceButton.disabled = false; };
  }

  function initializeCalendars() {
    const nowParts = partsInBrussels(new Date());
    calendarElements.forEach((calendarElement) => {
      state.calendars.set(calendarElement, { year: nowParts.year, monthIndex: nowParts.month - 1 });
      calendarElement.querySelector("[data-calendar-previous]").addEventListener("click", () => {
        const current = state.calendars.get(calendarElement);
        const previous = shiftedMonth(current.year, current.monthIndex, -1);
        state.calendars.set(calendarElement, previous);
        loadCalendar(calendarElement);
      });
      calendarElement.querySelector("[data-calendar-next]").addEventListener("click", () => {
        const current = state.calendars.get(calendarElement);
        const next = shiftedMonth(current.year, current.monthIndex, 1);
        state.calendars.set(calendarElement, next);
        loadCalendar(calendarElement);
      });
    });
  }

  function initializeServicePicker() {
    serviceButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.selectedService = button.dataset.serviceChoice || "consultation";
        serviceButtons.forEach((candidate) => {
          const selected = candidate === button;
          candidate.classList.toggle("is-selected", selected);
          candidate.setAttribute("aria-pressed", String(selected));
        });
      });
    });

    if (availabilityButton) {
      availabilityButton.addEventListener("click", async () => {
        const calendarElement = calendarElements[0];
        if (!calendarElement) return;
        calendarElement.dataset.slotType = state.selectedService;
        calendarElement.hidden = false;
        await loadCalendar(calendarElement);
        calendarElement.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  if (!client) {
    calendarElements.forEach((calendarElement) => {
      calendarElement.querySelector("[data-calendar-status]").textContent = "The calendar is temporarily unavailable.";
    });
    return;
  }

  initializeCalendars();
  initializeServicePicker();
  initializeVoiceRecognition();
  if (bookingForm) bookingForm.addEventListener("submit", submitBooking);
  if (confirmationForm) confirmationForm.addEventListener("submit", confirmBooking);
  document.querySelector("[data-cancel-selection]")?.addEventListener("click", () => {
    state.selectedSlot = null;
    bookingPanel.hidden = true;
  });
  if (applyCommandButton) applyCommandButton.addEventListener("click", applyOwnerCommand);
  if (assistantKeyButton) assistantKeyButton.addEventListener("click", createAssistantCredential);
  if (googleCalendarForm) googleCalendarForm.addEventListener("submit", connectGoogleCalendar);
  if (googleCalendarSync) googleCalendarSync.addEventListener("click", () => synchronizeAndReload(true));
  if (googleCalendarDisconnect) googleCalendarDisconnect.addEventListener("click", disconnectGoogleCalendar);
  document.querySelector("[data-copy-assistant-endpoint]")?.addEventListener("click", () => {
    copyAssistantValue(assistantEndpoint, "Shortcut endpoint copied.");
  });
  document.querySelector("[data-copy-assistant-token]")?.addEventListener("click", () => {
    copyAssistantValue(assistantToken, "Private voice key copied.");
  });
  document.querySelector("[data-command-clear]")?.addEventListener("click", () => {
    commandInput.value = "";
    clearStatus(commandStatus);
  });
  document.querySelector("[data-owner-refresh]")?.addEventListener("click", () => synchronizeAndReload(false));
  window.addEventListener("focus", () => synchronizeAndReload(false));

  initializeAuth().then(() => synchronizeAndReload(false));
})();
