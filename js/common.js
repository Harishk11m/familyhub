const FH_STATE_KEY = "family_hub_state_v1";
const FH_OTP_STORE_KEY = "family_hub_email_otps_v1";

function loadState() {
  try {
    const raw = localStorage.getItem(FH_STATE_KEY);
    if (!raw) {
      return { members: {}, activeUserId: "", messages: { direct: [], rooms: {} }, accessRequests: [] };
    }
    const parsed = JSON.parse(raw);
    parsed.members = parsed.members || {};
    parsed.messages = parsed.messages || { direct: [], rooms: {} };
    parsed.messages.direct = parsed.messages.direct || [];
    parsed.accessRequests = parsed.accessRequests || [];
    return parsed;
  } catch {
    return { members: {}, activeUserId: "", messages: { direct: [], rooms: {} }, accessRequests: [] };
  }
}

function saveState(state) {
  localStorage.setItem(FH_STATE_KEY, JSON.stringify(state));
}

function toTitleCase(str) {
  return String(str || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function normalizeId12(val) {
  return String(val || "").replace(/\D/g, "").slice(0, 12);
}

function isValidId12(val) {
  return /^\d{12}$/.test(normalizeId12(val));
}

function ensureMemberArrays(m) {
  if (!m) return null;
  m.parents = Array.isArray(m.parents) ? m.parents : [];
  m.children = Array.isArray(m.children) ? m.children : [];
  m.siblings = Array.isArray(m.siblings) ? m.siblings : [];
  m.minorChildren = Array.isArray(m.minorChildren) ? m.minorChildren : [];
  return m;
}

function calculateAge(dob) {
  if (!dob) return "";
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

function formatLocationBlock(city, state, pin, country) {
  const parts = [city, state, pin, country].map(x => String(x || "").trim()).filter(Boolean);
  return parts.length ? parts.join(", ") : "—";
}

function getFamilyGroupKey(membersMap, memberId) {
  const m = membersMap?.[memberId];
  if (!m) return "family";
  return m.familyGroupId || m.clanId || m.surname || memberId;
}

function findMemberByNameOrEmail(membersMap, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return null;
  const list = Object.values(membersMap || {});
  return (
    list.find(m => normalizeId12(m.uniqueId12 || m.id) === normalizeId12(q) && isValidId12(q)) ||
    list.find(m => String(m.email || "").trim().toLowerCase() === q) ||
    list.find(m => String(m.name || "").trim().toLowerCase() === q) ||
    list.find(m => String(m.name || "").trim().toLowerCase().includes(q)) ||
    null
  );
}

function linkParentChild(state, parentId, childId) {
  if (!state?.members?.[parentId] || !state?.members?.[childId] || parentId === childId) return;
  const p = ensureMemberArrays(state.members[parentId]);
  const c = ensureMemberArrays(state.members[childId]);
  if (!p.children.includes(childId)) p.children.push(childId);
  if (!c.parents.includes(parentId)) c.parents.push(parentId);
}

function populateOccupationSelect(selectEl, selectedVal) {
  if (!selectEl) return;
  const options = [
    "Aircraft Maintenance Engineer",
    "Entrepreneur / Business Owner",
    "Doctor / Healthcare",
    "Engineer / Technical",
    "Educator / Researcher",
    "Government / Public Service",
    "Homemaker",
    "Student",
    "Retired",
    "Other"
  ];
  selectEl.innerHTML = options
    .map(opt => `<option value="${opt}" ${opt === selectedVal ? "selected" : ""}>${opt}</option>`)
    .join("");
}

function renderNavbar(activeKey) {
  const nav = document.getElementById("navbar");
  if (!nav) return;
  const links = [
    { key: "tree", label: "Family Tree", href: "index.html" },
    { key: "clans", label: "Varna & Clans", href: "clans.html" },
    { key: "profile", label: "Profile", href: "profile.html" },
    { key: "chat", label: "Chats", href: "chat.html" }
  ];
  nav.innerHTML = `
    <a href="index.html" style="font-size:1.05rem;color:#0f766e;">Family Hub</a>
    <div class="nav-links">
      ${links.map(l => `<a href="${l.href}" class="${activeKey === l.key ? "active" : ""}">${l.label}</a>`).join("")}
      <button class="btn" id="nav-admin-toggle" type="button" style="padding:0.32rem 0.65rem;font-size:0.8rem;">${isAdminUnlocked() ? "Admin: ON (Lock)" : "Admin Mode"}</button>
    </div>
  `;
}

// Email OTP gate for profile updates (email ID is intentionally allowed across multiple profiles)
function requestEmailOtpGate(title, email, onVerified) {
  const cleanEmail = String(email || "").trim();
  if (!cleanEmail) {
    alert("Please enter an email ID to receive an OTP for profile update.");
    return;
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  try {
    const store = JSON.parse(localStorage.getItem(FH_OTP_STORE_KEY) || "{}");
    store[cleanEmail.toLowerCase()] = { code, createdAt: Date.now() };
    localStorage.setItem(FH_OTP_STORE_KEY, JSON.stringify(store));
  } catch {}

  const entered = prompt(
    `${title}\n\nOTP sent to: ${cleanEmail}\n(Local demo verification code: ${code})\n\nEnter the 6-digit OTP to confirm profile update:`
  );
  if (entered === null) return;
  if (String(entered).trim() === code) {
    onVerified();
  } else {
    alert("Invalid OTP. Profile update was not saved.");
  }
}
function maskId12(val) {
  const digits = normalizeId12(val);
  if (digits.length < 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

function maskMobile(mobile) {
  const digits = String(mobile || "").replace(/\D/g, "");
  if (!digits) return "Hidden (Request Access)";
  if (digits.length <= 4) return "XXXX";
  return `XXXXXX${digits.slice(-4)}`;
}

function ensureAccessGrants(state) {
  state.accessGrants = state.accessGrants || {};
  state.accessRequests = state.accessRequests || [];
  return state;
}

function isProfileOwner(state, viewerId, targetId) {
  if (!viewerId || !targetId) return false;
  return String(viewerId) === String(targetId);
}

function canViewPrivateField(state, viewerId, targetId, field) {
  if (field === "uniqueId12") return false; // Never visible to anyone in UI
  if (isProfileOwner(state, viewerId, targetId)) return true;
  const grants = state.accessGrants?.[targetId]?.[viewerId] || [];
  return grants.includes(field);
}

function hasPendingAccessRequest(state, viewerId, targetId, field) {
  return (state.accessRequests || []).some(
    r => r.requesterId === viewerId && r.targetId === targetId && r.field === field && r.status === "pending"
  );
}
const FH_ADMIN_SESSION_KEY = "family_hub_admin_unlocked_v1";
const FH_ADMIN_PASSCODE_KEY = "family_hub_admin_passcode_v1";

function getAdminPasscode() {
  try {
    return localStorage.getItem(FH_ADMIN_PASSCODE_KEY) || "ADMIN123";
  } catch {
    return "ADMIN123";
  }
}

function isAdminUnlocked() {
  try {
    return sessionStorage.getItem(FH_ADMIN_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function unlockAdminMode() {
  const expected = getAdminPasscode();
  const entered = prompt("Enter Admin Passcode to unlock Admin profile creation:");
  if (entered === null) return false;
  if (String(entered).trim() === expected) {
    try { sessionStorage.setItem(FH_ADMIN_SESSION_KEY, "1"); } catch {}
    return true;
  }
  alert("Incorrect Admin passcode.");
  return false;
}

function lockAdminMode() {
  try { sessionStorage.removeItem(FH_ADMIN_SESSION_KEY); } catch {}
}

function setAdminPasscodeWithOtp(email) {
  requestEmailOtpGate("Set New Admin Passcode", email, () => {
    const nextCode = prompt("Enter new Admin Passcode (min 6 chars):");
    if (!nextCode || nextCode.trim().length < 6) {
      return alert("Passcode must be at least 6 characters.");
    }
    try {
      localStorage.setItem(FH_ADMIN_PASSCODE_KEY, nextCode.trim());
      sessionStorage.setItem(FH_ADMIN_SESSION_KEY, "1");
    } catch {}
    alert("Admin passcode updated.");
  });
}


  const adminBtn = document.getElementById("nav-admin-toggle");
  adminBtn?.addEventListener("click", () => {
    if (isAdminUnlocked()) {
      lockAdminMode();
      location.reload();
    } else if (unlockAdminMode()) {
      location.reload();
    }
  });
