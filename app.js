import {pilotPassword, moneyStage, moneyPermission, moneyQueueSpecs, validateMoneyItems} from "./leader-pilot.js?v=326";
import {TOOL_CATALOG,TOOL_BY_ID,EXTRA_TOOL_DEFAULTS,missingToolDefaults} from "./tool-catalog.js?v=325";
import {locationTree} from "./location-tree.js?v=323";
import {createSpaces} from "./spaces-tool.js?v=325";
import {createMusic} from "./music-tool.js?v=323";
import {createNotes} from "./notes-tool.js?v=323";
import {configureMonitor,monitorHTML} from "./firebase-monitor.js?v=323";
import {createLinksTool} from "./links-tool.js?v=323";
import {createEvents} from "./events-tool.js?v=323";
import {createVillageForms} from "./village-forms.js?v=323";
import {createHuddle} from "./huddle.js?v=323";
import {createWorkspace} from "./onboarding-workspace.js?v=323";
import {CONTENT} from "./onboarding-content.js?v=323";
import { OVA_SCHEDULE } from "./onboarding-schedule.js?v=323";
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  EmailAuthProvider, reauthenticateWithCredential,
  deleteUser,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  onSnapshot,
  collection,
  doc,
  getDoc as firebaseGetDoc,
  getDocs as firebaseGetDocs,
  getDocsFromServer,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy, limit,
  serverTimestamp, arrayUnion, runTransaction
} from "./firebase-monitor.js?v=323";

// Diagnostic counts only: successful explicit SDK reads, not billable usage.
const vvReadStats = new Map();
function vvRecordRead(ref, count) {
  const key = ref?.path || "query (collection/filter)";
  const row = vvReadStats.get(key) || {requests:0,documents:0};
  row.requests++; row.documents += count; vvReadStats.set(key,row);
}
async function getDoc(ref) { const result=await firebaseGetDoc(ref); vvRecordRead(ref,result.exists()?1:0); return result; }
async function getDocs(ref, fresh=false) { const result=await (fresh ? getDocsFromServer(ref) : firebaseGetDocs(ref)); vvRecordRead(ref,result.size); return result; }
window.vvReadReport = () => { const rows=Array.from(vvReadStats,([source,stats])=>({source,...stats})); console.table(rows); return rows; };
const VV_APP_VERSION = "v326-leader-pilot-candidate";
console.log("VILLAGE VIBES PHASE 1 VERSION:", VV_APP_VERSION);
const DEV_MODE = false;

// Firebase config is already filled in for this project.
// First system admin is created manually in Firebase Auth + Firestore.

const firebaseConfig = {
  apiKey: "AIzaSyB7GIoqjmbmUwHKJgQiKnXVBu7JzSgZ6cI",
  authDomain: "villagevibes-a5385.firebaseapp.com",
  projectId: "villagevibes-a5385",
  storageBucket: "villagevibes-a5385.firebasestorage.app",
  messagingSenderId: "262735062876",
  appId: "1:262735062876:web:69b3f88203420199d6c399"
};


const FIRST_SYSTEM_ADMIN_UID = ""; // Optional override. First-run setup also creates a systemAdmin user.
const DEFAULT_AUTH_PASSWORD = "P4ssw0rd";
const SYSTEM_EMAIL_DOMAIN = "villagevibes.com";

const SAVED_SCHOOL_KEY = "villageVibesLastSchoolId";
const RECENT_USERS_KEY = "villageVibesRecentLoginUsers";
const TOOL_PREFS_KEY = "villageVibesToolPrefs";
const THEME_PREF_KEY = "villageVibesTheme";
const STAY_LOGGED_IN_KEY = "villageVibesStayLoggedIn";
const VILLAGE_VOICE_SESSION_KEY = "villageVibesVillageVoiceUnsavedSession";
const VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY = "villageVoiceExplicitSlotLayoutV97";
const LETTERLAND_SPRITE_LOCAL_PREFIX = "local:letterlandSprite:";
const LETTERLAND_SPRITE_FIRESTORE_PREFIX = "firestore:letterlandSprite:";
const LETTERLAND_SPRITE_LOCAL_INDEX_KEY = "villageVibesLetterlandSpriteIndex";
const LETTERLAND_FIRESTORE_SAFE_IMAGE_BYTES = 900000;
const LETTERLAND_FIRESTORE_CHUNK_BYTES = 650000;
const VILLAGE_VOICE_EMPTY_SLOT = "__voice_empty__";

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

function writeLocalJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {}
}


function makeTinyHash(text = "") {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function pruneLetterlandSpriteLocalStorage(keepKey = "") {
  try {
    const index = readLocalJson(LETTERLAND_SPRITE_LOCAL_INDEX_KEY, []);
    index.forEach(item => { if (item?.key && item.key !== keepKey) localStorage.removeItem(item.key); });
    Object.keys(localStorage).forEach(key => { if (key.startsWith(LETTERLAND_SPRITE_LOCAL_PREFIX) && key !== keepKey) localStorage.removeItem(key); });
    writeLocalJson(LETTERLAND_SPRITE_LOCAL_INDEX_KEY, keepKey ? [{ key: keepKey, savedAt: new Date().toISOString() }] : []);
  } catch (err) {}
}

function storeLetterlandSpriteLocally(dataUrl = "") {
  if (!dataUrl) return "";
  const id = `${Date.now().toString(36)}_${makeTinyHash(dataUrl).slice(0, 8)}`;
  const key = `${LETTERLAND_SPRITE_LOCAL_PREFIX}${id}`;
  window.__vvLetterlandSpriteSheet = dataUrl;
  try { sessionStorage.setItem(key, dataUrl); } catch (err) {}
  try {
    pruneLetterlandSpriteLocalStorage();
    localStorage.setItem(key, dataUrl);
    writeLocalJson(LETTERLAND_SPRITE_LOCAL_INDEX_KEY, [{ key, savedAt: new Date().toISOString(), bytes: dataUrl.length }]);
    return key;
  } catch (err) {
    try {
      // One more pass: older saved drafts can hold big data URLs. Keep the current runtime sheet,
      // but clear old Letterland local copies so the latest sheet has the best chance to survive reloads.
      pruneLetterlandSpriteLocalStorage();
      localStorage.setItem(key, dataUrl);
      writeLocalJson(LETTERLAND_SPRITE_LOCAL_INDEX_KEY, [{ key, savedAt: new Date().toISOString(), bytes: dataUrl.length }]);
      return key;
    } catch (err2) {
      console.warn("Could not store Letterland sprite sheet locally.", err2);
      return "__LETTERLAND_RUNTIME_ONLY__";
    }
  }
}

function getLetterlandSpriteFirestoreId(ref = "") {
  const raw = String(ref || "");
  return raw.startsWith(LETTERLAND_SPRITE_FIRESTORE_PREFIX) ? raw.slice(LETTERLAND_SPRITE_FIRESTORE_PREFIX.length) : "";
}

function getLetterlandSpriteCacheKey(id = "current") {
  return `__vvLetterlandSpriteSheet_${id || "current"}`;
}

function resolveLetterlandSpriteSheet(value = "") {
  const raw = String(value || "");
  if (!raw) return "";
  if (raw === "__LETTERLAND_RUNTIME_ONLY__") return window.__vvLetterlandSpriteSheet || "";
  if (raw.startsWith(LETTERLAND_SPRITE_FIRESTORE_PREFIX)) {
    const id = getLetterlandSpriteFirestoreId(raw) || "current";
    return window[getLetterlandSpriteCacheKey(id)] || window.__vvLetterlandSpriteSheet || "";
  }
  if (raw.startsWith(LETTERLAND_SPRITE_LOCAL_PREFIX)) {
    try { return localStorage.getItem(raw) || sessionStorage.getItem(raw) || window.__vvLetterlandSpriteSheet || ""; } catch (err) { try { return sessionStorage.getItem(raw) || window.__vvLetterlandSpriteSheet || ""; } catch (_) { return window.__vvLetterlandSpriteSheet || ""; } }
  }
  return raw;
}

function getLetterlandSpriteSheetRefFromForm(form) {
  const realForm = form || getWeeklyThemesForm();
  const field = realForm?.querySelector('[name="letterlandSpriteSheet"]');
  return field?.value || "";
}

async function saveLetterlandSpriteSheetToFirestore(dataUrl = "", id = "current") {
  const safeId = id || "current";
  const text = String(dataUrl || "");
  if (!text) return "";
  const chunks = [];
  for (let i = 0; i < text.length; i += LETTERLAND_FIRESTORE_CHUNK_BYTES) chunks.push(text.slice(i, i + LETTERLAND_FIRESTORE_CHUNK_BYTES));
  const chunksRef = collection(db, "letterlandSpriteSheets", safeId, "chunks");
  try {
    const old = await getDocs(chunksRef);
    await Promise.all(old.docs.map(d => deleteDoc(doc(db, "letterlandSpriteSheets", safeId, "chunks", d.id))));
  } catch (err) {}
  await Promise.all(chunks.map((chunk, i) => setDoc(doc(db, "letterlandSpriteSheets", safeId, "chunks", String(i).padStart(4, "0")), { i, chunk })));
  await setDoc(doc(db, "letterlandSpriteSheets", safeId), {
    chunkCount: chunks.length,
    bytes: text.length,
    updatedAt: serverTimestamp(),
    updatedBy: state.session?.uid || ""
  }, { merge: true });
  window[getLetterlandSpriteCacheKey(safeId)] = text;
  window.__vvLetterlandSpriteSheet = text;
  return `${LETTERLAND_SPRITE_FIRESTORE_PREFIX}${safeId}`;
}

async function loadLetterlandSpriteSheetFromFirestore(ref = "") {
  const id = getLetterlandSpriteFirestoreId(ref);
  if (!id) return "";
  const cached = window[getLetterlandSpriteCacheKey(id)];
  if (cached) return cached;
  const snap = await getDocs(query(collection(db, "letterlandSpriteSheets", id, "chunks"), orderBy("i")));
  const dataUrl = snap.docs.map(d => d.data()?.chunk || "").join("");
  if (dataUrl) {
    window[getLetterlandSpriteCacheKey(id)] = dataUrl;
    window.__vvLetterlandSpriteSheet = dataUrl;
  }
  return dataUrl;
}

async function getLetterlandSpriteSheetRefForSave(form) {
  const realForm = form || getWeeklyThemesForm();
  const field = realForm?.querySelector('[name="letterlandSpriteSheet"]');
  const raw = field?.value || "";
  if (!raw) return "";
  if (raw.startsWith(LETTERLAND_SPRITE_FIRESTORE_PREFIX)) return raw;
  const resolved = resolveLetterlandSpriteSheet(raw) || raw;
  if (resolved && resolved.length > LETTERLAND_FIRESTORE_SAFE_IMAGE_BYTES) {
    const ref = await saveLetterlandSpriteSheetToFirestore(resolved, "current");
    if (field) field.value = ref;
    return ref;
  }
  return raw;
}

function getThemePreference() {
  try { return localStorage.getItem(THEME_PREF_KEY) || "light"; } catch (err) { return "light"; }
}

function applyThemePreference(theme) {
  const safeTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = safeTheme;
  try { localStorage.setItem(THEME_PREF_KEY, safeTheme); } catch (err) {}
}

function toggleThemePreference() {
  const nextTheme = getThemePreference() === "dark" ? "light" : "dark";
  applyThemePreference(nextTheme);
  return nextTheme;
}

function getStayLoggedInPreference() {
  try { return localStorage.getItem(STAY_LOGGED_IN_KEY) === "true"; } catch (err) { return false; }
}

function setStayLoggedInPreference(value) {
  try { localStorage.setItem(STAY_LOGGED_IN_KEY, value ? "true" : "false"); } catch (err) {}
}

async function applyLoginPersistence(stayLoggedIn) {
  await setPersistence(auth, stayLoggedIn ? browserLocalPersistence : browserSessionPersistence);
}

async function waitForFirebaseAuthReady() {
  if (auth.currentUser) return auth.currentUser;
  return await new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user || null);
    }, () => {
      off();
      resolve(null);
    });
  });
}

async function restorePersistedSessionIfAvailable() {
  await applyLoginPersistence(getStayLoggedInPreference());
  const firebaseUser = await waitForFirebaseAuthReady();
  if (!firebaseUser?.uid) return false;
  await readPilotMode();
  const profile = await readUser(firebaseUser.uid);
  if (!profile || profile.active === false || (leaderPilotEnabled&&!profile.pilotEnabled&&!isSystemAdmin(profile))) {
    await signOut(auth).catch(() => {});
    return false;
  }
  state.session = profile;
  rememberPickedUser(profile);
  if(profile.pilotEnabled&&!profile.passwordSet){state.modal={type:"forcePasswordSetup"};return true;}
  await refreshSessionData();
  return true;
}

function clearOldAppCachesInBackground() {
  try {
    const last = localStorage.getItem("villageVibesAppVersion");
    localStorage.setItem("villageVibesAppVersion", VV_APP_VERSION);
    if (last && last !== VV_APP_VERSION && window.caches?.keys) {
      caches.keys().then(keys => keys.forEach(key => caches.delete(key))).catch(() => {});
      navigator.serviceWorker?.getRegistrations?.().then(regs => regs.forEach(reg => reg.unregister())).catch(() => {});
    }
  } catch (err) {}
}


function getToolPrefs() {
  return readLocalJson(TOOL_PREFS_KEY, { order: [], bookmarks: [], hidden: [] });
}
function saveToolPrefs(prefs) { writeLocalJson(TOOL_PREFS_KEY, prefs); }
function getCampusCaresOpenPreference() { return getToolPrefs().campusCaresOpenMode || "submitPopup"; }
function setCampusCaresOpenPreference(mode) { const prefs=getToolPrefs(); prefs.campusCaresOpenMode=mode; saveToolPrefs(prefs); }
function isToolBookmarked(toolId) { return (getToolPrefs().bookmarks || []).includes(toolId); }
function isToolHidden(toolId) { return (getToolPrefs().hidden || []).includes(toolId); }
function getToolConfig(toolKey) { return state.appTools.find(t=>t.id===toolKey&&(t.key||t.id)===toolKey) || state.appTools.find(t => (t.key || t.id) === toolKey) || {}; }
function isToolActive(toolKey) {
  return getToolConfig(toolKey).active !== false;
}
function canOpenTool(user, toolKey) {
  return !!user && getAvailableTools(user).some(t => t.id === toolKey);
}
function getToolDisplay(tool) {
  const cfg=getToolConfig(tool.id);
  return {...tool,title:cfg.name||tool.title,desc:cfg.description??tool.desc,imageData:cfg.imageData||""};
}
function orderToolsForHome(tools) {
  const prefs=getToolPrefs(),idx=new Map((prefs.order||[]).map((id,i)=>[id,i]));
  return [...tools].sort((a,b)=>(idx.get(a.id)??999)-(idx.get(b.id)??999)||String(a.title).localeCompare(String(b.title)));
}
function toolImageSource(id){return getToolConfig(id).imageData||"";}

function renderToolTile(tool, extraClass = "") {
  const t = getToolDisplay(tool);
  const bookmarked = isToolBookmarked(t.id), admin=hasFullDevAccess(state.session), active=isToolActive(t.id);
  const availability=active?"Active":"Hidden";
  const rolloutTip=active?`Hide ${t.title} from other users`:`Activate ${t.title} for eligible users`;
  return `<div class="home-tool-wrap ${admin?'vv-admin-tool':''} ${admin&&!active?'vv-tool-rollout-hidden':''} ${extraClass}" draggable="true" data-drag-tool="${t.id}" data-tool-card="${t.id}">
    <button class="tool-tile square-tool-tile" data-tool="${t.id}" type="button">
      ${t.imageData ? `<img class="tool-tile-image" src="${escapeHtml(t.imageData)}" alt="${escapeHtml(t.title)}" loading="lazy" />` : `<div class="tool-icon">${t.icon}</div>`}
      <h3>${escapeHtml(t.title)}</h3>
    </button>
    ${admin?`<button class="mini-icon-button vv-home-rollout ${active?'is-active':'is-hidden'}" type="button" data-toggle-tool-active="${escapeHtml(t.id)}" aria-label="${escapeHtml(availability+': '+rolloutTip)}" aria-pressed="${active}" title="${escapeHtml(rolloutTip)}" ${appToolsReady&& !toolRolloutPending.has(t.id)?'':'disabled'}><span class="vv-rollout-dot" aria-hidden="true"></span>${toolRolloutPending.has(t.id)?'Saving…':appToolsReady?availability:appToolsError?'Unavailable':'Checking…'}</button>`:''}
    <div class="tool-tile-controls">
      ${t.id === "campusCares" ? `<button class="mini-icon-button" type="button" title="Tool settings" aria-label="Campus Cares settings" data-campus-open-menu>⋯</button>` : ""}
      <button class="mini-icon-button" type="button" title="${bookmarked ? "Unpin" : "Pin to sidebar"}" aria-label="${bookmarked ? "Unpin" : "Pin to sidebar"} ${escapeHtml(t.title)}" data-bookmark-tool="${t.id}">${bookmarked ? "★" : "☆"}</button>

      ${admin?"":`<button class="mini-icon-button" type="button" title="Hide tool from my home" aria-label="Hide ${escapeHtml(t.title)} from my home" data-hide-tool="${t.id}">×</button>`}
      ${t.id === "campusCares" ? `<div class="tool-tile-menu" data-campus-open-menu-panel><strong>Open Campus Cares to:</strong><button type="button" data-campus-open-mode="submitPopup">Submit Request popup</button><button type="button" data-campus-open-mode="tool">Open the tool</button><button type="button" data-campus-open-mode="submitted">View Your Submissions</button></div>` : ""}
    </div>
  </div>`;
}
function rolloutNotificationVisible(n) {
  const key=n?.toolKey||n?.tool;
  return !key||hasFullDevAccess(state.session)||(appToolsKnown&&(TOOL_BY_ID.has(key)?canOpenTool(state.session,key):isToolActive(key)));
}
function getUnreadNotificationCount() { return state.notifications.filter(rolloutNotificationVisible).filter(n => !notificationRead(n)).length; }
function notificationRead(n){return n.readBy?.includes(state.session?.uid) || (!n.readBy && n.read === true);}

function saveLastSelectedSchool(schoolId) {
  if (!schoolId) return;
  try { localStorage.setItem(SAVED_SCHOOL_KEY, schoolId); } catch (err) {}
}

function getSavedSchoolId() {
  try { return localStorage.getItem(SAVED_SCHOOL_KEY) || ""; } catch (err) { return ""; }
}

function isRecentlyPickableUser(user) {
  return getRosterGroup(user) === "staff";
}

function rememberPickedUser(user) {
  if (!user?.uid || !state.selectedSchoolId || !isRecentlyPickableUser(user)) return;
  const existing = readLocalJson(RECENT_USERS_KEY, []);
  const next = [
    { uid: user.uid, schoolId: state.selectedSchoolId, pickedAt: Date.now() },
    ...existing.filter(item => item.uid !== user.uid || item.schoolId !== state.selectedSchoolId)
  ].slice(0, 12);
  writeLocalJson(RECENT_USERS_KEY, next);
}

function getRecentRosterUsers() {
  const recent = readLocalJson(RECENT_USERS_KEY, []);
  return recent
    .filter(item => item.schoolId === state.selectedSchoolId)
    .map(item => state.roster.find(u => u.uid === item.uid))
    .filter(user => user && isRecentlyPickableUser(user))
    .sort(byName)
    .slice(0, 4);
}

function getUserRoleKeys(user) {
  const roles = Array.isArray(user?.roles) && user.roles.length ? user.roles : [getPrimaryRole(user)];
  return roles.map(normalizeRoleKey);
}

function getRosterGroup(user) {
  const roles = getUserRoleKeys(user);
  if (roles.some(r => ["owner", "admin", "systemadmin", "system-admin", "system_admin", "dev", "leader", "lead"].includes(r))) return "leaders";
  return "staff";
}

function renderRosterButton(user) {
  return `<button class="name-button slim-name-button" data-login-uid="${user.uid}" type="button">${user.firstName || ""} ${user.lastName || ""}</button>`;
}

function renderRosterSection(title, users, emptyText = "No users found.") {
  return `
    <div class="roster-section">
      <h3>${title}</h3>
      <div class="name-grid four">
        ${users.length ? users.map(renderRosterButton).join("") : `<div class="empty grid-empty">${emptyText}</div>`}
      </div>
    </div>
  `;
}

const PERMISSION_TOOLS = [
  ...TOOL_CATALOG.filter(t=>["maps","spaces","music","notes"].includes(t.id)).map(t=>({key:t.id,name:t.title,permissions:[]})),
  { key: "links", name: "Links", permissions: [{key:"use",label:"Use Links",description:"Save personal links, share with the campus, and send links to coworkers."}] },
  { key: "events", name: "Events", permissions: [
    {key:"view",label:"View Events",description:"Browse event tiles and read planning and history records for assigned campuses."},
    {key:"manage",label:"Manage Events",description:"Add, edit, delete, and import events and upload event images for assigned campuses."}
  ] },
  { key: "weatherWatch", name: "Weather Watch", permissions: [
    { key: "view", label: "View campus weather", description: "View campus weather status and its last update." },
    { key: "manage", label: "Manage campus weather", description: "Leaders can refresh readings and set a campus-wide outdoor play code." }
  ] },
  { key: "campusEnrollment", name: "Campus Enrollment", permissions: [
    { key: "manage", label: "Update campus enrollment", description: "Enter enrollment for a campus to calculate monthly budgets. Assign to DOSO only." }
  ] },
  { key: "curriculum", name: "Curriculum", permissions: [
    { key: "viewThemes", label: "View Weekly Themes", description: "Read the weekly themes calendar." },
    { key: "editThemes", label: "Manage Weekly Themes", description: "Create and update weekly themes." },
    { key: "viewOle", label: "View OLE Kits", description: "Browse locations, sheds, kits, and material catalog." },
    { key: "editOle", label: "Manage OLE Inventory", description: "Add, edit, and organize locations, kits, materials, and categories." },
    { key: "importOle", label: "Import OLE Materials", description: "Import material lists from CSV." },
    { key: "submitFeedback", label: "Submit Curriculum Feedback", description: "Send feedback to school leadership." },
    { key: "reviewFeedback", label: "Review Curriculum Feedback", description: "Read submitted feedback." }
  ] },
  { key: "appCamera", name: "App Camera", permissions: [
    { key: "use", label: "Use Camera & Gallery", description: "Capture, upload and reuse photos for assigned schools." },
    { key: "manage", label: "Manage Gallery", description: "Move photos between albums and permanently delete them." }
  ] },
  { key: "photoPrint", name: "Photo Print and Edit", permissions: [
    { key: "use", label: "Use Photo Print", description: "Open photo layouts, edit and print images." }
  ] },
  {
    key: "moneyRequests",
    name: "Money Requests",
    permissions: [
      {
        key: "submit",
        label: "Money Request Form",
        description: "Can see and submit money requests."
      },
      {
        key: "approvePending",
        label: "Pending DOSO Approval",
        description: "Can view newly submitted requests and complete the first approval step. This can require a specific position like DOSO."
      },
      {
        key: "processApproved",
        label: "Owner Approval / Final Approved",
        description: "Can view DOSO-approved requests, complete the owner approval step, and view final approved requests."
      },
      {
        key: "addReceipts",
        label: "Approved Requests / Add Receipts",
        description: "Can see owner-approved requests and add receipt photos and receipt line details."
      }
    ]
  },
  {
    key: "villageForms",
    name: "Village Forms",
    permissions: [{key:"manage",label:"Build and publish forms",description:"Create templates, assign forms, and review responses"}]
  },
  {
    key: "huddle",
    name: "The Huddle",
    permissions: [{key:"vote",label:"Vote on solutions",description:"Leadership voting"},{key:"approve",label:"Approve and assign solutions",description:"DOSO / owner approval"}]
  },
  {
    key: "campusCares",
    name: "Campus Cares",
    permissions: [
      { key: "submit", label: "Submit Campus Care Requests", description: "Can submit campus care tasks and see their own submitted tasks." },
      { key: "assigned", label: "Tasks Assigned To Me", description: "Can see tasks assigned directly to them." },
      { key: "viewAll", label: "All Tasks Read Only", description: "Can see all active tasks for their assigned school location(s), but cannot manage them." },
      { key: "manage", label: "Manage Campus Care Tasks", description: "Can see all tasks, update statuses, add leader notes, and assign tasks to leaders/owners." }
    ]
  },
  {
    key: "notifications",
    name: "Notifications",
    permissions: [
      { key: "campusOwnStatus", label: "Campus Cares: My Request Status Updates", description: "Can turn on alerts when status updates are added to their own submitted tasks." },
      { key: "campusAssigned", label: "Campus Cares: Tasks Assigned To Me", description: "Can turn on alerts when a Campus Cares task is assigned to them." },
      { key: "campusNotes", label: "Campus Cares: Notes On Visible Tasks", description: "Can turn on alerts when leader notes are added to tasks they can see." },
      { key: "campusSchoolSubmitted", label: "Campus Cares: New School Requests", description: "Can turn on alerts when any Campus Cares task is submitted for their assigned school location(s)." },
      { key: "moneyRequests", label: "Money Requests Notifications", description: "Can turn on alerts for Money Request activity they are allowed to see." },
      { key: "villageForms", label: "Village Forms", description: "New published forms, collaborator invitations and new responses to forms you manage." },
      { key: "huddle", label: "The Huddle", description: "New discussions, participants, proposals and decisions involving you." }
    ]
  },
  {
    key: "coreChampion",
    name: "Core Count Champion",
    permissions: [
      { key: "vote", label: "Vote / Nominate", description: "Can nominate and vote for Core Counts Champion." },
      { key: "manage", label: "Manage Champion Voting", description: "Can open rounds, pick winners, and manage eligibility." }
    ]
  },
  {
    key: "villageVoice",
    name: "Printables",
    permissions: [
      {
        key: "editFlyer",
        label: "Edit Printables",
        description: "Can open Printables and edit printable items like Village Voice, Teacher Bio, Door Reminders, and Illness Notice."
      },
      {
        key: "arrangeFlyer",
        label: "Arrange Printable Layouts",
        description: "Can drag printable blocks into full-width or side-by-side layouts."
      }
    ]
  }
];

function getRolePermissionValue(role, toolKey, permissionKey) {
  return role?.permissions?.[toolKey]?.[permissionKey] || { enabled: false, positions: [] };
}

function collectRolePermissions(form) {
  const permissions = {};

  PERMISSION_TOOLS.forEach(tool => {
    permissions[tool.key] = {};
    (tool?.permissions || []).forEach(permission => {
      const enabledInput = form.querySelector(`[name="perm__${tool.key}__${permission.key}"]`);
      const positionInputs = Array.from(form.querySelectorAll(`[name="pos__${tool.key}__${permission.key}"]:checked`));

      permissions[tool.key][permission.key] = {
        enabled: !!enabledInput?.checked,
        positions: positionInputs.map(i => i.value)
      };
    });
  });

  return permissions;
}


const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let state = {
  session: null,
  portalChoice: "choose",
  schools: [],
  roster: [],
  users: [],
  positions: [],
  roles: [],
  moneyRequestTypes: [],
  moneyRequests: [],
  campusCareLocations: [],
  campusCareStatuses: [],
  campusCareTasks: [],
  campusCareDiscussions: [],
  budgetCodes: [],
  campusEnrollments: {},
  importantDates: [],
  weeklyThemes: [],
  curriculumTab: "weeklyThemes",
  curriculumOle: [],
  curriculumFeedback: [],
  curriculumLoadedAt: 0,
  curriculumFeedbackTheme: "",
  curriculumSchoolId: "",
  weeklyThemesDraftImages: {},
  weeklyThemesDraftTiles: {},
  certificates: [],
  appSettings: {},
  appTools: [],
  notifications: [],
  villageVoiceDraft: null,
  printableDrafts: {},
  illnessNoticeTemplates: [],
  printableTab: "villageVoice",
  villageVoiceSelectedMonth: String(new Date().getMonth() + 1).padStart(2, "0"),
  expandedVillageVoiceEditorId: "",
  editingImportantDateId: "",
  toolAdminTab: "moneyRequests",
  selectedMoneyApprovalIds: [],
  selectedSchoolId: "",
  adminTab: "schools",
  leadershipTab: "users",
  ownerTab: "budgetCodes",
  budgetAnalytics: {period:"month", offset:0, school:"all", chart:"bars", metric:"spent"},
  moneyRequestsTab: "submit",
  campusCaresTab: "submit",
  expandedCampusCareId: "",
  activeCampusDiscussionId: "",
  expandedMoneyRequestId: "",
  expandedPermissionToolKey: "moneyRequests",
  expandedHomeToolKey: "moneyRequests",
  notificationsOpen: false,
  modal: null,
  toast: "",
  currentView: "landing",
  adminLoginOpen: false,
  devViewRoleKey: "",
  devViewPosition: "",
  devViewSchoolId: "",
  editMoneyRequestId: "",
  onboardingStep: 0,
  publicShareView: null,
  publicShareUsers: [],
  coreChampionRounds: [],
  photoPrint: { photos: [], texts: [], selectedId: "", selectedIds: [], selectedType: "", nextZ: 1, loaded: false, zoom: 0.75, contextMenu: null }
};

const $app = document.getElementById("app");

function safeLower(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function makeDisplayName(user) {
  return `${user.firstName || ""} ${(user.lastName || "").slice(0, 1)}.`.trim();
}


const WHAT_I_LIKE_SUGGESTIONS = {
  restaurants: ["McDonald's", "Chick-fil-A", "Starbucks", "Panera", "Chipotle", "Jersey Mike's", "Subway", "Taco Bell", "Wendy's", "Cook Out", "Dunkin'", "Bojangles"],
  drinks: ["Starbucks", "Dunkin'", "Sweet Tea", "Coffee", "Dr Pepper", "Diet Coke", "Coke Zero", "Sprite", "Lemonade", "Water", "Sparkling Water"],
  shops: ["Target", "Amazon", "Walmart", "TJ Maxx", "Marshalls", "Hobby Lobby", "Michael's", "Bath & Body Works", "HomeGoods", "Dollar Tree", "Five Below"],
  snacks: ["Chocolate", "Reese's", "M&M's", "Skittles", "Sour Patch Kids", "Goldfish", "Popcorn", "Pretzels", "Chips", "Trail Mix", "Fruit"],
  candle: ["Vanilla", "Lavender", "Fresh Linen", "Pumpkin Spice", "Cinnamon", "Eucalyptus", "Mahogany Teakwood", "Apple", "Coconut", "Coffee"],
  flower: ["Sunflowers", "Roses", "Tulips", "Daisies", "Lilies", "Peonies", "Hydrangeas", "Carnations"],
  color: ["Blue", "Green", "Pink", "Purple", "Yellow", "Red", "Orange", "Teal", "Black", "White", "Gold"],
  team: ["NC State", "UNC", "Duke", "Carolina Panthers", "Carolina Hurricanes", "Charlotte Hornets", "Atlanta Braves"],
  special: ["I love handwritten notes", "I collect mugs", "I love plants", "I enjoy reading", "I love cozy blankets", "I enjoy puzzles", "I love classroom supplies"],
  dietary: ["No allergies", "Gluten free", "Dairy free", "Nut allergy", "Vegetarian", "Vegan", "No pork", "No seafood", "Low sugar"]
};

function likeDatalistId(key) { return `likeSuggestions_${key}`; }
function renderLikeDatalist(key) {
  const items = WHAT_I_LIKE_SUGGESTIONS[key] || [];
  return `<datalist id="${likeDatalistId(key)}">${items.map(v => `<option value="${escapeHtml(v)}"></option>`).join("")}</datalist>`;
}

const WHAT_I_LIKE_FIELDS = [

  ["restaurants", "Favorite Restaurants / Places to Eat"],
  ["drinks", "Favorite Drinks"],
  ["shops", "Favorite Places to Shop"],
  ["snacks", "Favorite Snacks / Candy / Treats"],
  ["candle", "Favorite Candle Smell"],
  ["flower", "Favorite Flower"],
  ["color", "Favorite Color"],
  ["team", "Favorite Team"],
  ["special", "Something Special About Me"]
];

function normalizeLikeList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || "").trim()).filter(Boolean);
  return String(value || "").split(/\n|;/).map(v => v.trim()).filter(Boolean);
}

function getWhatILike(user = {}) {
  const v = user.whatILike || {};
  const out = {};
  WHAT_I_LIKE_FIELDS.forEach(([key]) => { out[key] = normalizeLikeList(key === "dietary" ? (v.dietary || v.allergies || "") : v[key]); });
  return out;
}

function collectLikeList(form, key) {
  const chips = Array.from(form.querySelectorAll(`[data-like-chip-value="${key}"]`)).map(i => i.value.trim()).filter(Boolean);
  const modern = Array.from(form.querySelectorAll(`[name="like_${key}"]`)).map(i => i.value.trim()).filter(Boolean);
  const combined = [...chips, ...modern];
  if (combined.length) return Array.from(new Set(combined));
  const legacyName = "like" + key.charAt(0).toUpperCase() + key.slice(1);
  return normalizeLikeList(form[legacyName]?.value || "");
}

function collectWhatILike(form) {
  const out = {};
  WHAT_I_LIKE_FIELDS.forEach(([key]) => { out[key] = collectLikeList(form, key); });
  return out;
}

function renderLikeChip(key, value) {
  return `<span class="like-chip" data-like-chip><input type="hidden" data-like-chip-value="${key}" value="${escapeHtml(value)}" /><span>${escapeHtml(value)}</span><button type="button" class="like-chip-remove" data-remove-like-chip aria-label="Remove ${escapeHtml(value)}">−</button></span>`;
}

function renderLikeRows(key, values = []) {
  const chips = (values || []).filter(Boolean).map(value => renderLikeChip(key, value)).join("");
  return `<div class="like-chip-list ${chips ? "" : "is-empty"}" data-like-chip-list="${key}">${chips || `<span class="like-empty-hint">No items yet.</span>`}</div>
  <div class="like-entry-row" data-like-row>
    <input name="like_${key}" value="" list="${likeDatalistId(key)}" placeholder="Type one favorite..." autocomplete="off" data-like-entry-input="${key}" />
    <button type="button" class="secondary small like-add-button hidden" data-add-like-row="${key}" title="Add item">+</button>
  </div>
  ${renderLikeDatalist(key)}`;
}

function renderWhatILikeFields(user = {}) {
  const v = getWhatILike(user);
  return `<div class="what-i-like-editor dynamic-likes-editor">
    <div class="likes-editor-intro">
      <h3>What I Like</h3>
      <p class="helper">Add one favorite at a time. Start typing and suggestions will appear, then press + or Enter to add it to the list.</p>
    </div>
    <div class="likes-editor-grid">
      ${WHAT_I_LIKE_FIELDS.map(([key, label]) => `<section class="like-editor-card" data-like-group="${key}">
        <div class="like-card-heading"><h4>${escapeHtml(label)}</h4><small>${(WHAT_I_LIKE_SUGGESTIONS[key] || []).slice(0,3).map(escapeHtml).join(" • ")}</small></div>
        <div data-like-rows="${key}">${renderLikeRows(key, v[key])}</div>
      </section>`).join("")}
    </div>
  </div>`;
}

function renderWhatILikeDisplay(user = {}, compact = false) {
  const v = getWhatILike(user);
  const items = WHAT_I_LIKE_FIELDS.map(([key, label]) => [label, v[key]]).filter(([, value]) => Array.isArray(value) && value.length);
  if (!items.length) return `<p class="helper">No favorites have been added yet.</p>`;
  return `<div class="likes-grid ${compact ? "compact-likes-grid" : ""}">${items.map(([label, values]) => `<div class="like-tile"><small>${escapeHtml(label)}</small><strong>${values.map(value => `<span>${escapeHtml(value)}</span>`).join("")}</strong></div>`).join("")}</div>`;
}

const ONBOARDING_STEPS = ["Confirm identity", "Welcome wagon", "Education & bio", "What I like", "Paperwork & finish"];
function getOnboardingMissingItems(user = {}) {
  return [...ONBOARDING_STEPS.filter((_,i) => !(user.onboardingPrototypeSteps || []).includes(i)), ...OVA_SCHEDULE.flatMap(d=>d.tasks.filter(t=>!t.breakOnly && !user.onboardingScheduleProgress?.[t.id]).map(t=>t.id))];
}
function getOnboardingStatusHtml(user = {}) {
  return `<div class="onboarding-mini-checklist">${ONBOARDING_STEPS.map((label,i)=>`<span>${(user.onboardingPrototypeSteps||[]).includes(i)?"✓":"○"} ${label}</span>`).join("")}</div>`;
}

function isOnboardingRequired(user = {}) {
  return !!user && user.active !== false && (user.onboardingRequired === true || user.pinResetRequired === true);
}

function isOnboardingComplete(user = {}) {
  return getOnboardingMissingItems(user).length === 0;
}

function getResolvedRoleKeys(user) {
  const rawRoles = getUserRoleKeys(user);
  const resolved = new Set(rawRoles);

  // Users may store either the role key (ex: dev) or the role name
  // (ex: System Admin). Resolve both through the Roles collection.
  state.roles.forEach(role => {
    const key = normalizeRoleKey(role.key);
    const name = normalizeRoleKey(role.name);
    if ((key && rawRoles.includes(key)) || (name && rawRoles.includes(name))) {
      if (key) resolved.add(key);
      if (name) resolved.add(name);
    }
  });

  return Array.from(resolved);
}

function hasAnyRole(user, allowed) {
  const allowedKeys = allowed.map(normalizeRoleKey);
  return getResolvedRoleKeys(user).some(role => allowedKeys.includes(role));
}

function isSystemAdmin(user) {
  return user?.uid === FIRST_SYSTEM_ADMIN_UID || hasAnyRole(user, ["systemadmin", "system-admin", "system_admin", "system admin", "dev"]);
}

// Preview mode is a UI/permission simulation, never an authorization grant.
// Only the signed-in developer's own identity is previewed; other users retain their roles.
function getViewedRoleUser(user) {
  if (!user || !state.session || user.uid !== state.session.uid || !devPreviewActive()) return user;
  return getPermissionUser(user);
}

function hasViewedRole(user, allowed) {
  const viewed = getViewedRoleUser(user);
  // The original admin UID and roleKeys must not leak into preview checks.
  if (viewed !== user) return hasAnyRole(viewed, allowed);
  return hasAnyRole(user, allowed);
}

function isLeaderOrAdmin(user) {
  if (user?.uid === state.session?.uid && devPreviewActive())
    return hasViewedRole(user, ["lead", "leader", "owner", "admin", "systemadmin", "dev"]);
  return isSystemAdmin(user) || hasAnyRole(user, ["lead", "leader", "owner", "admin"]);
}

function canUseLeadership(user) {
  return isLeaderOrAdmin(user);
}

function canUseSystemAdmin(user) {
  if (user?.uid === state.session?.uid && devPreviewActive())
    return hasViewedRole(user, ["systemadmin", "system-admin", "system_admin", "system admin", "dev"]);
  return isSystemAdmin(user);
}

function canUseOwnersPanel(user) {
  if (user?.uid === state.session?.uid && devPreviewActive())
    return hasViewedRole(user, ["owner", "systemadmin", "dev"]);
  return isSystemAdmin(user) || hasAnyRole(user, ["owner"]);
}

function normalizeRoleKey(value) {
  return String(value || "").trim().toLowerCase();
}

function roleRequiresPassword(roleKey) {
  const key = normalizeRoleKey(roleKey);
  return ["lead", "leader", "owner", "admin", "systemadmin", "system-admin", "system_admin", "dev"].includes(key);
}

function getPrimaryRole(user) {
  if (user?.role) return user.role;
  if (Array.isArray(user?.roles) && user.roles.length) return user.roles[0];
  return "teacher";
}

function devPreviewActive() {
  return isSystemAdmin(state.session) && (!!state.devViewRoleKey || !!state.devViewPosition || !!state.devViewSchoolId);
}

function hasFullDevAccess(user = state.session) {
  return isSystemAdmin(user) && !devPreviewActive();
}

function getPermissionUser(user = state.session) {
  if (!user) return user;
  if (!isSystemAdmin(user) || !devPreviewActive()) return user;
  return {
    ...user,
    role: state.devViewRoleKey || getPrimaryRole(user),
    roles: [state.devViewRoleKey || getPrimaryRole(user)].filter(Boolean),
    roleKeys: [state.devViewRoleKey || getPrimaryRole(user)].filter(Boolean),
    teamPosition: state.devViewPosition || user.teamPosition || user.position || "",
    position: state.devViewPosition || user.position || user.teamPosition || "",
    ...(state.devViewSchoolId ? { schoolIds: [state.devViewSchoolId], schoolId: state.devViewSchoolId } : {})
  };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch] || ch));
}

function getUserUsedName(user) {
  return (user?.usedName || user?.displayName || `${user?.firstName || ""} ${user?.lastName || ""}`).trim();
}

let moneyToastTimer;
function showToast(message) {
  if(["moneyRequests","pilotPassword"].includes(state.currentView)){
    const text=document.querySelector(".toast")||document.createElement("div");
    text.className="toast";text.setAttribute("role","status");text.textContent=String(message);
    if(!text.isConnected)document.body.append(text);
    clearTimeout(moneyToastTimer);moneyToastTimer=setTimeout(()=>text.remove(),6000);return;
  }
  state.toast = message;
  renderCurrentView();
  setTimeout(() => {
    state.toast = "";
    renderCurrentView();
  }, 3500);
}

function byName(a, b) {
  return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
}

async function loadSchools() {
  // Avoid composite indexes in Phase 1: read schools, then filter/sort in the browser.
  const snap = await getDocs(collection(db, "schools"));
  state.schools = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(s => s.active !== false)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const savedSchoolId = getSavedSchoolId();
  if (!state.selectedSchoolId && savedSchoolId && state.schools.some(s => s.id === savedSchoolId)) {
    state.selectedSchoolId = savedSchoolId;
  }
  if (!state.selectedSchoolId && state.schools.length) state.selectedSchoolId = state.schools[0].id;
}

async function loadRoster() {
  if (!state.selectedSchoolId) {
    state.roster = [];
    return;
  }
  // Avoid composite indexes in Phase 1: query by school membership, then filter active in the browser.
  const snap = await getDocs(query(collection(db, "users"), where("schoolIds", "array-contains", state.selectedSchoolId)));
  state.roster = snap.docs
    .map(d => ({ uid: d.id, ...d.data() }))
    .filter(u => u.active !== false)
    .sort(byName);
}

let leaderPilotEnabled = false;
async function readPilotMode() {
  try { const snap=await getDoc(doc(db,"pilotSettings","config")); leaderPilotEnabled=snap.exists()&&snap.data().enabled===true; }
  catch(err) { /* Testing rules may not allow public config reads. Keep last known state. */ }
  return leaderPilotEnabled;
}
function restrictedPilot(user=state.session) { return !!user && (leaderPilotEnabled||user.pilotEnabled===true) && !isSystemAdmin(user); }
function pilotMemberRecord(u) {
  return { firstName:u.firstName||"",lastName:u.lastName||"",usedName:u.usedName||"", role:u.role||"",roles:[u.role||""],roleId:u.roleId||"", teamPosition:u.teamPosition||"",schoolIds:u.schoolIds||[], active:u.active!==false,pilotEnabled:true,notificationSettings:u.notificationSettings||{} };
}
async function refreshLandingData() {
  await readPilotMode();
  if(leaderPilotEnabled){state.portalChoice="team";state.roster=[];await loadAppSettings();return;}
  await loadSchools();
  await loadAppSettings();
  await loadRoster();
}


async function loadAllUsers() {
  const snap = await getDocs(collection(db, restrictedPilot()?"pilotMembers":"users"));
  state.users = snap.docs
    .map(d => ({ uid: d.id, ...d.data() }))
    .filter(u => u.active !== false)
    .filter(u => restrictedPilot() || userSchoolMatchesScope(u.schoolIds || (u.schoolId ? [u.schoolId] : []), state.session))
    .sort(byName);
}

// Navigation can reuse recently loaded admin data; mutations always call the
// default (forced) refresh. Concurrent requests share one in-flight load.
let adminDataLoadedAt = 0;
let adminDataLoadPromise = null;
async function refreshAdminData({ maxAgeMs = 0 } = {}) {
  if (maxAgeMs > 0 && adminDataLoadedAt && Date.now() - adminDataLoadedAt < maxAgeMs) return;
  if (adminDataLoadPromise) return adminDataLoadPromise;
  adminDataLoadPromise = (async () => {
    // These collections are independent. Fetch in parallel instead of making
    // every Firestore round trip wait for the previous one.
    await Promise.all([
      loadSchools(), loadAllUsers(), loadPositions(), loadRoles(),
      loadCoreChampionRounds(), loadMoneyRequestTypes(), loadMoneyRequests(),
      loadCampusCaresAdmin(), loadCampusCareTasks(), loadCampusCareDiscussions(),
      loadBudgetCodes(), loadCampusEnrollments(), loadImportantDates(), loadWeeklyThemes(),
      loadCertificates(), loadAppSettings(), loadAppTools(), watchNotifications(),
      loadVillageVoiceDraft(), loadPrintableDrafts(), loadIllnessNoticeTemplates()
    ]);
    await initializeMissingToolSettings();
    adminDataLoadedAt = Date.now();
  })();
  try { return await adminDataLoadPromise; }
  finally { adminDataLoadPromise = null; }
}

// Switching panels within a short period should not re-download everything.
async function refreshSessionData() {
  adminDataLoadedAt=0;
  if(state.session?.pilotEnabled && !state.session.passwordSet)return;
  if(restrictedPilot()){
    await Promise.all([loadSchools(),loadPositions(),loadRoles(),loadAppSettings(),loadAppTools()]);
    await Promise.all([loadAllUsers(),watchNotifications()]);
    state.roster=[];return;
  }
  await Promise.all([loadSchools(),loadAllUsers(),loadPositions(),loadRoles(),loadImportantDates(),loadWeeklyThemes(),loadCertificates(),loadAppSettings(),loadAppTools(),watchNotifications()]);
  await initializeMissingToolSettings();
  state.roster=state.users.filter(u=>getUserSchoolIds(u).includes(state.selectedSchoolId));
}
let sharedSpaceRows=[];
async function loadSharedSpaces(){sharedSpaceRows=[];const ids=allowedSchoolIds();const rows=await Promise.all(ids.map(async schoolId=>{try{const snap=await getDocs(collection(db,'locationSpaces',schoolId,'spaces'));return locationTree(snap.docs.map(d=>({id:d.id,...d.data()}))).map(x=>({...x,schoolId}));}catch(e){console.warn('Space load failed',e);return []}}));sharedSpaceRows=rows.flat();}
function sharedSpaceOptions(schoolId,selected='',all=false){return sharedSpaceRows.filter(x=>allowedSchoolIds().includes(x.schoolId)&&(!schoolId||x.schoolId===schoolId)&&(x.available||selected===x.id)).map(x=>`<option value="${escapeHtml(x.id)}" ${x.id===selected?'selected':''}>${escapeHtml((all?getSchoolNameById(x.schoolId)+' / ':'')+x.path+(x.available?'':' (Archived)'))}</option>`).join('')}
function sharedCampusFields(schoolId){return `<label>Building / Space<select name="sharedSpaceId" data-shared-campus required><option value="">Select location / space</option>${sharedSpaceOptions(schoolId)}</select></label>`}
function sharedCampusPayload(form,schoolId){if(!form.sharedSpaceId)return {};const x=sharedSpaceRows.find(x=>x.schoolId===schoolId&&x.id===form.sharedSpaceId.value&&x.available);if(!x)throw Error('Select an active space at this location');const top=sharedSpaceRows.find(y=>y.schoolId===schoolId&&y.id===x.ancestors[0]);return {spaceId:x.id,spacePath:x.path,buildingId:top?.id||x.id,buildingName:top?.name||x.name,sublocation:x.ancestors.length>1?x.path.split(' / ').slice(1).join(' / '):''};}
async function refreshPrintablesData(){
  await Promise.all([loadAllUsers(),loadVillageVoiceDraft(),loadPrintableDrafts(),loadIllnessNoticeTemplates(),loadSharedSpaces()]);
}
async function refreshAdminDataForNavigation() {
  return refreshAdminData({ maxAgeMs: 30000 });
}

async function refreshMoneyRequestsData() {
  // Keep the Money Requests tool fast by loading only the collections it needs.
  // The full admin refresh was pulling every admin collection on every tool click.
  await Promise.all([
    loadMoneyRequestTypes(),
    loadMoneyRequests(),
    loadAllUsers(),
    loadBudgetCodes(),
    loadCampusEnrollments(),
    watchNotifications()
  ]);
}

function showAppLoading(message = "Loading...") {
  hideAppLoading();
  const overlay = document.createElement("div");
  overlay.className = "app-loading-overlay";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  overlay.innerHTML = `<div class="app-loading-card"><div class="app-spinner"></div><strong>${message}</strong></div>`;
  document.body.appendChild(overlay);
}

function hideAppLoading() {
  document.querySelector(".app-loading-overlay")?.remove();
}

async function withAppLoading(message, task) {
  showAppLoading(message);
  try {
    await new Promise(resolve => requestAnimationFrame(resolve));
    return await task();
  } finally {
    hideAppLoading();
  }
}


async function loadPositions() {
  const snap = await getDocs(collection(db, "positions"));
  state.positions = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(p => p.active !== false)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

async function loadRoles() {
  const snap = await getDocs(collection(db, "roles"));
  state.roles = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(r => r.active !== false)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}


async function loadMoneyRequestTypes() {
  const snap = await getDocs(collection(db, "moneyRequestTypes"));
  state.moneyRequestTypes = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(t => t.active !== false)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

async function loadMoneyRequests() {
  const ref=collection(db,"moneyRequests");
  const user=state.session;
  if(!user){state.moneyRequests=[];return;}
  let snaps;
  if(hasFullDevAccess(user))snaps=[await getDocs(ref)];
  else {
    const ids=allowedSchoolIds(user);
    const allowed=key=>hasToolPermission(user,"moneyRequests",key);
    const queries=moneyQueueSpecs(user.uid,ids,allowed).map(spec=>query(ref,...spec.map(([field,op,val])=>where(field,op,val))));
    snaps=await Promise.all(queries.map(q=>getDocs(q)));
  }
  state.moneyRequests=[...new Map(snaps.flatMap(snap=>snap.docs.map(d=>[d.id,{id:d.id,...d.data()}]))).values()].sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0));
}

async function loadCampusCaresAdmin() {
  const [locSnap, statusSnap] = await Promise.all([
    getDocs(collection(db, "campusCareLocations")),
    getDocs(collection(db, "campusCareStatuses"))
  ]);
  state.campusCareLocations = locSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active !== false).sort((a,b)=>String(a.building||"").localeCompare(String(b.building||"")));
  state.campusCareStatuses = statusSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active !== false).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0) || String(a.name||"").localeCompare(String(b.name||"")));
}

async function loadCampusCareTasks() {
  const snap = await getDocs(collection(db, "campusCareTasks"));
  state.campusCareTasks = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b)=>{
    const at = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : 0);
    const bt = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : 0);
    return bt-at;
  });
}

async function loadCampusCareDiscussions() {
  const snap = await getDocs(collection(db, "campusCareDiscussions"));
  state.campusCareDiscussions = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b)=>{
    const at = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.createdAt?.toMillis ? a.createdAt.toMillis() : 0);
    const bt = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.createdAt?.toMillis ? b.createdAt.toMillis() : 0);
    return bt-at;
  });
  const visible=state.campusCareDiscussions.filter(d=>d.active!==false&&!d.removedAt&&!d.completedAt&&campusDiscussionInUserScope(d));
  await loadDiscussionImages(visible.find(d=>d.id===state.activeCampusDiscussionId)||visible[0]);
}

function getDefaultCampusCareStatus() {
  return { id: "", name: "", color: "" };
}
function getCampusStatus(id) { return state.campusCareStatuses.find(s => s.id === id) || getDefaultCampusCareStatus(); }
function isCampusCompleted(task) { return !!task.statusId && /completed|complete|done/i.test(getCampusStatus(task.statusId).name || task.statusName || ""); }
function campusTaskInUserScope(task, user = state.session) { return userSchoolMatchesScope(task.schoolIds || (task.schoolId ? [task.schoolId] : []), user) && recordMatchesActiveSchool(task); }
function campusDate(value) { try { const d=value?.toDate?value.toDate():new Date(value||Date.now()); return `${String(d.getMonth()+1).padStart(2,"0")}/${String(d.getDate()).padStart(2,"0")}/${String(d.getFullYear()).slice(-2)}`; } catch(err){ return ""; } }
function campusTime(value) { try { const d=value?.toDate?value.toDate():new Date(value||Date.now()); return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch(err){ return ""; } }
function campusShortStamp(value) { try { const d=value?.toDate?value.toDate():new Date(value||Date.now()); return `${String(d.getMonth()+1).padStart(2,"0")}/${String(d.getDate()).padStart(2,"0")} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).toLowerCase()}`; } catch(err){ return ""; } }
function campusDiscussionInUserScope(d, user = state.session) { return userSchoolMatchesScope(d.schoolIds || (d.schoolId ? [d.schoolId] : []), user) && recordMatchesActiveSchool(d); }
function activeCampusDiscussions() { return state.campusCareDiscussions.filter(d=>d.active!==false && !d.removedAt && !d.completedAt && campusDiscussionInUserScope(d)); }
function campusNoteList(list=[]) { return [...list].sort((a,b)=>new Date(a.at||0)-new Date(b.at||0)); }
function notificationSettingEnabled(user, key) { const settings=user?.notificationSettings||{}; return settings.inApp!==false && settings[key]!==false; }
function notificationAllowedForUser(user, key) { return ["villageForms","huddle"].includes(key) ? user?.accountType !== "family" : hasToolPermission(user, "notifications", key) || hasFullDevAccess(user); }
function usersAllowedForNotification(key, schoolIds=[]) { return state.users.filter(u => u.active !== false && notificationAllowedForUser(u, key) && notificationSettingEnabled(u, key) && userSchoolMatchesScope(schoolIds, u)); }
async function notifyParticipants(toolKey, recipients, title, body, schoolIds=[],targetTab=""){
  const unique=[...new Set((recipients||[]).filter(id=>id&&id!==state.session?.uid))];
  const eligible=unique.filter(id=>{const u=state.users.find(u=>u.uid===id);return u&&u.active!==false&&notificationSettingEnabled(u,toolKey)&&notificationAllowedForUser(u,toolKey);});
  await Promise.all(eligible.map(id=>createNotification({title,body,toolKey,targetTab,toUids:[id],schoolIds})));
}
function campusTaskSchoolIds(taskOrFormLoc) { return recordSchoolIds(taskOrFormLoc); }
async function createNotificationsForUsers(users, payload) {
  const unique = [...new Map(users.filter(Boolean).map(u => [u.uid, u])).values()];
  await Promise.all(unique.map(u => createNotification({ ...payload, toUids: [u.uid] }).catch(()=>{})));
}
function campusLeaderUsers() { return state.users.filter(u => getRosterGroup(u) === "leaders" && u.active !== false && userSchoolMatchesScope(u.schoolIds || (u.schoolId ? [u.schoolId] : []), state.session)).sort(byName); }
async function refreshCampusCaresData() { await Promise.all([loadAllUsers(), loadCampusCaresAdmin(), loadCampusCareTasks(), loadCampusCareDiscussions(),loadSharedSpaces()]); }


async function loadImportantDates() {
  try {
    const snap = await getDocs(collection(db, "importantDates"));
    state.importantDates = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  } catch (err) { state.importantDates = []; }
}

async function loadWeeklyThemes() {
  try {
    const snap = await getDocs(collection(db, "weeklyThemes"));
    state.weeklyThemes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const current = state.weeklyThemes.find(t => t.id === "current");
    const ref = current?.letterlandSpriteSheet || "";
    if (String(ref).startsWith(LETTERLAND_SPRITE_FIRESTORE_PREFIX)) {
      await loadLetterlandSpriteSheetFromFirestore(ref).catch(err => console.warn("Could not load shared Letterland sprite sheet.", err));
    }
  } catch (err) { state.weeklyThemes = []; }
}


async function loadCertificates() {
  try {
    const snap = await getDocs(collection(db, "certificates"));
    state.certificates = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(c => c.active !== false)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  } catch (err) { state.certificates = []; }
}

function normalizeEducationList(value) {
  if (Array.isArray(value)) return value.map(item => ({ level: item.level || "", field: item.field || "", certificate: item.certificate || "" })).filter(item => item.level || item.field || item.certificate);
  if (typeof value === "string" && value.trim()) return [{ level: "", field: value.trim(), certificate: "" }];
  return [];
}

function educationDisplayText(item) {
  if (!item) return "";
  if (item.level === "Certificate") return item.certificate || item.field || "Certificate";
  if (item.level === "High School Diploma") return item.field ? `High School Diploma, Class of ${item.field}` : "High School Diploma";
  const level = item.level || "Education";
  const field = item.field || "";
  return field ? `${level} in ${field}` : level;
}

function collectEducationEntries(form) {
  return Array.from(form.querySelectorAll("[data-education-row]")).map(row => ({
    level: row.querySelector('[name="educationLevel"]')?.value || "",
    field: row.querySelector('[name="educationGradYear"]')?.value || row.querySelector('[name="educationField"]')?.value?.trim() || "",
    certificate: row.querySelector('[name="educationCertificate"]')?.value || ""
  })).filter(item => item.level || item.field || item.certificate);
}

function renderEducationBuilder(user = {}) {
  const items = normalizeEducationList(user.educationList || user.education);
  const rows = items.length ? items : [{ level: "", field: "", certificate: "" }];
  return `<div class="education-builder" data-education-builder>
    <label class="field-label">Education / Certificates</label>
    <div data-education-rows>${rows.map(renderEducationRow).join("")}</div>
    <button type="button" class="secondary small" data-add-education-row>+ Add another education item</button>
  </div>`;
}

function renderEducationRow(item = {}) {
  const levels = ["", "High School Diploma", "Certificate", "Associate Degree", "Bachelor's Degree", "Master's Degree", "Doctorate", "Other"];
  const certs = state.certificates || [];
  const isCert = item.level === "Certificate";
  const isHighSchool = item.level === "High School Diploma";
  const currentYear = new Date().getFullYear();
  const gradYears = Array.from({ length: currentYear - 1949 }, (_, i) => String(currentYear - i));
  return `<div class="education-row" data-education-row>
    <select name="educationLevel" data-education-level title="${escapeHtml(item.level || "Select level...")}">
      ${levels.map(l => `<option value="${escapeHtml(l)}" ${item.level === l ? "selected" : ""}>${l || "Select level..."}</option>`).join("")}
    </select>
    <span class="education-in ${isCert || isHighSchool ? "hidden" : ""}">in</span>
    <input name="educationField" class="${isCert || isHighSchool ? "hidden" : ""}" value="${escapeHtml(!isHighSchool ? (item.field || "") : "")}" placeholder="Early Childhood Education" />
    <select name="educationGradYear" data-education-grad-year class="${isHighSchool ? "" : "hidden"}" title="${escapeHtml(item.field || "Graduation year...")}">
      <option value="">Graduation year...</option>
      ${gradYears.map(y => `<option value="${escapeHtml(y)}" ${String(item.field || "") === y ? "selected" : ""}>${escapeHtml(y)}</option>`).join("")}
    </select>
    <select name="educationCertificate" data-education-certificate class="${isCert ? "" : "hidden"}" title="${escapeHtml(item.certificate || "Select certificate...")}">
      <option value="">Select certificate...</option>
      ${certs.map(c => `<option value="${escapeHtml(c.name || "")}" ${item.certificate === c.name ? "selected" : ""}>${escapeHtml(c.name || "")}</option>`).join("")}
    </select>
    <button type="button" class="secondary small education-remove-btn" data-remove-education-row>Remove</button>
  </div>`;
}

function refreshEducationCertificateOptions(scope = document) {
  const builder = scope.closest?.("[data-education-builder]") || scope.querySelector?.("[data-education-builder]") || document.querySelector("[data-education-builder]");
  if (!builder) return;
  const selects = Array.from(builder.querySelectorAll('[name="educationCertificate"]'));
  const selected = selects.map(sel => sel.value).filter(Boolean);
  selects.forEach(sel => {
    Array.from(sel.options).forEach(opt => {
      if (!opt.value) return;
      const usedElsewhere = selected.includes(opt.value) && sel.value !== opt.value;
      opt.disabled = usedElsewhere;
      opt.hidden = usedElsewhere;
      opt.style.display = usedElsewhere ? "none" : "";
    });
    sel.title = sel.value || "Select certificate...";
  });
  builder.querySelectorAll('[name="educationLevel"]').forEach(sel => { sel.title = sel.value || "Select level..."; });
}

function getWeeklyThemeSettings() {
  return state.weeklyThemes.find(t => t.id === "current") || { id: "current", startingDate: "", themes: {} };
}

function getWeeklyThemeField(settings, fieldName, week) {
  return ((settings && settings[fieldName]) || {})[String(week)] || "";
}

function setWeeklyThemeField(bucket, week, value) {
  bucket[String(week)] = String(value || "").trim();
}

function normalizeCurriculumImportPayload(payload) {
  const rawWeeks = Array.isArray(payload?.weeks) ? payload.weeks : Array.isArray(payload) ? payload : [];
  return rawWeeks.map((item, index) => {
    const weekNumber = Number(item.weekNumber || item.week || item.globalWeek || index + 1);
    return {
      weekNumber: Number.isFinite(weekNumber) && weekNumber > 0 ? weekNumber : index + 1,
      dateRange: item.dateRange || item.dates || "",
      month: item.month || "",
      monthNumber: item.monthNumber || "",
      weekOfMonth: item.weekOfMonth || "",
      label: item.label || item.monthWeek || "",
      theme: item.theme || "",
      letterland: item.letterland || item.letterlandConcentration || "",
      seedlingsValue: item.seedlingsValue || item.seedlingsValues || "",
      ideasEvents: item.ideasEvents || item.ideas || item.events || item.additionalEvents || ""
    };
  }).filter(item => item.weekNumber >= 1 && item.weekNumber <= 60);
}

function addDaysToIsoDate(dateText, days) {
  if (!dateText) return "";
  const d = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0,10);
}

function formatShortDate(dateText) {
  if (!dateText) return "";
  const d = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateText;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function dateIsInMonth(dateText, monthValue, endDateText = "") {
  if (!dateText) return false;
  const month = Number(monthValue || 1);
  const start = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(start.getTime())) return false;
  const end = endDateText ? new Date(`${endDateText}T12:00:00`) : start;
  const safeEnd = Number.isNaN(end.getTime()) ? start : end;
  const monthStart = new Date(start.getFullYear(), month - 1, 1, 12, 0, 0);
  const monthEnd = new Date(start.getFullYear(), month, 0, 12, 0, 0);
  if (start.getFullYear() !== monthStart.getFullYear() && safeEnd.getFullYear() !== monthStart.getFullYear()) return false;
  return start <= monthEnd && safeEnd >= monthStart;
}

function importantDateDisplayDate(item) {
  return item?.dateLabel || (item?.endDate ? `${formatShortDate(item.date)}-${formatShortDate(item.endDate)}` : formatShortDate(item?.date));
}

function birthdayDateForDisplay(birthday) {
  if (!birthday) return "";
  const parts = String(birthday).split("-");
  if (parts.length < 3) return "";
  const y = new Date().getFullYear();
  return `${y}-${parts[1]}-${parts[2]}`;
}

function renderBirthdayDropdowns(birthday = "") {
  const parts = String(birthday || "").split("-");
  const currentYear = new Date().getFullYear();
  const selectedYear = parts[0] || String(currentYear - 18);
  const selectedMonth = parts[1] || "";
  const selectedDay = parts[2] || "";
  const months = [
    ["01", "January"], ["02", "February"], ["03", "March"], ["04", "April"], ["05", "May"], ["06", "June"],
    ["07", "July"], ["08", "August"], ["09", "September"], ["10", "October"], ["11", "November"], ["12", "December"]
  ];
  const years = [];
  for (let y = currentYear - 14; y >= currentYear - 90; y--) years.push(String(y));
  if (selectedYear && !years.includes(selectedYear)) years.unshift(selectedYear);
  return `<div class="grid three birthday-dropdown-grid" data-birthday-dropdowns>
    <label>Birth Month<select name="birthdayMonth" required><option value="">Month...</option>${months.map(([value, label]) => `<option value="${value}" ${selectedMonth === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label>Birth Day<select name="birthdayDay" required><option value="">Day...</option>${Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map(day => `<option value="${day}" ${selectedDay === day ? "selected" : ""}>${Number(day)}</option>`).join("")}</select></label>
    <label>Birth Year<select name="birthdayYear" required>${years.map(year => `<option value="${year}" ${selectedYear === year ? "selected" : ""}>${year}</option>`).join("")}</select></label>
  </div>`;
}

function collectBirthdayFromForm(form) {
  if (form.birthdayMonth || form.birthdayDay || form.birthdayYear) {
    const m = form.birthdayMonth?.value || "";
    const d = form.birthdayDay?.value || "";
    const y = form.birthdayYear?.value || "";
    return (m && d && y) ? `${y}-${m}-${d}` : "";
  }
  return form.birthday?.value || "";
}

function getAutoBirthdayImportantDates() {
  return (state.users || []).filter(u => u.birthday).map(u => ({
    id: `birthday_${u.uid}`,
    date: birthdayDateForDisplay(u.birthday),
    description: `${getUserUsedName(u)} Birthday`,
    autoBirthday: true
  })).filter(item => item.date);
}

function getAllImportantDateItems() {
  return [...(state.importantDates || []).filter(d => !recordSchoolIds(d).length ? isSystemAdmin(state.session) : recordMatchesActiveSchool(d)), ...getAutoBirthdayImportantDates()]
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
}

function renderImportantDatesLines(monthValue) {
  const items = getAllImportantDateItems().filter(item => dateIsInMonth(item.date, monthValue, item.endDate));
  return items.map(item => `${importantDateDisplayDate(item)} — ${item.description || ""}`.trim()).filter(Boolean);
}

function getVillageVoiceMonthWeeks(monthValue) {
  const settings = getWeeklyThemeSettings();
  const start = settings.startingDate || "";
  const weeks = [];
  for (let i = 1; i <= 52; i++) {
    const weekStart = addDaysToIsoDate(start, (i - 1) * 7);
    if (!weekStart || !dateIsInMonth(weekStart, monthValue)) continue;
    weeks.push({ week: i, date: weekStart });
  }
  return weeks;
}

function renderWeeklyThemeLines(monthValue) {
  const settings = getWeeklyThemeSettings();
  return getVillageVoiceMonthWeeks(monthValue).map(({ week, date }) => {
    const theme = getWeeklyThemeField(settings, "themes", week);
    const ideas = getWeeklyThemeField(settings, "ideasEvents", week);
    const label = getWeeklyThemeField(settings, "labels", week) || `Week ${week}`;
    return theme ? `${label} (${formatShortDate(date)}) — ${theme}${ideas ? `\n${ideas}` : ""}` : "";
  }).filter(Boolean);
}

function renderVillageVoiceMonthlyThemeLines(monthValue) {
  const settings = getWeeklyThemeSettings();
  return getVillageVoiceMonthWeeks(monthValue).map(({ week }) => {
    const theme = getWeeklyThemeField(settings, "themes", week);
    const weekOfMonth = getWeeklyThemeField(settings, "weekOfMonths", week);
    const displayWeek = weekOfMonth || week;
    return theme ? `Week ${displayWeek} – ${theme}` : "";
  }).filter(Boolean);
}

function getVillageVoiceLetterLandItems(monthValue) {
  const settings = getWeeklyThemeSettings();
  const images = settings.letterImages || {};
  const tiles = settings.letterlandSpriteTiles || {};
  const sheet = resolveLetterlandSpriteSheet(settings.letterlandSpriteSheet || "");
  const rows = settings.letterlandSpriteRows || 1;
  const cols = settings.letterlandSpriteCols || 1;
  return getVillageVoiceMonthWeeks(monthValue).slice(0, 5).map(({ week, date }) => ({
    week,
    date,
    weekOfMonth: getWeeklyThemeField(settings, "weekOfMonths", week) || "",
    letterland: getWeeklyThemeField(settings, "letterlands", week),
    image: images[String(week)] || "",
    spriteTile: tiles[String(week)] || "",
    spriteSheet: sheet,
    spriteRows: rows,
    spriteCols: cols,
    spriteWidth: settings.letterlandSpriteWidth || 0,
    spriteHeight: settings.letterlandSpriteHeight || 0,
    spriteMarginX: settings.letterlandSpriteMarginX || 0,
    spriteMarginY: settings.letterlandSpriteMarginY || 0,
    spriteGapX: settings.letterlandSpriteGapX || 0,
    spriteGapY: settings.letterlandSpriteGapY || 0,
    spriteCellW: settings.letterlandSpriteCellW || 0,
    spriteCellH: settings.letterlandSpriteCellH || 0
  })).filter(item => item.image || item.spriteTile || item.letterland);
}

function nextVillageVoiceMonthValue(monthValue) {
  const n = Math.max(1, Math.min(12, Number(monthValue || 1)));
  return String(n === 12 ? 1 : n + 1).padStart(2, "0");
}

function villageVoiceMonthName(monthValue) {
  return new Date(2026, Number(monthValue || 1) - 1, 1).toLocaleString("en-US", { month: "long" });
}

function renderVillageVoiceSaveDateLines(monthValue, includeNextMonth = false) {
  const lineForMonth = (m) => getAllImportantDateItems()
    .filter(item => item.includeInVillageVoice === true)
    .filter(item => dateIsInMonth(item.date, m))
    .map(item => `${importantDateDisplayDate(item)} — ${item.description || ""}`.trim())
    .filter(Boolean);
  const currentLines = lineForMonth(monthValue);
  if (!includeNextMonth) return currentLines;
  const nextMonth = nextVillageVoiceMonthValue(monthValue);
  const nextLines = lineForMonth(nextMonth);
  if (!nextLines.length) return currentLines;
  return [...currentLines, `${villageVoiceMonthName(nextMonth)} Dates`, ...nextLines];
}

async function loadAppSettings() {
  try {
    const snap = await getDoc(doc(db, "appSettings", "branding"));
    state.appSettings = snap.exists() ? { id: snap.id, ...snap.data() } : {};
  } catch (err) { state.appSettings = {}; }
}

async function saveBrandingSettings(form) {
  await setDoc(doc(db, "appSettings", "branding"), {
    ovaLogoData: form.ovaLogoData?.value || state.appSettings?.ovaLogoData || "",
    updatedAt: serverTimestamp(),
    updatedBy: state.session?.uid || ""
  }, { merge: true });
  showToast("Branding saved.");
}

// Shared rollout configuration: one Firestore subscription per signed-in user.
let appToolsUnsubscribe=null, appToolsUid=null, appToolsPromise=null, appToolsReady=false, appToolsKnown=false, appToolsError=false, appToolsGeneration=0, appToolsResolve=null;
const toolRolloutPending=new Set(), toolImageDrafts=new Map();
let toolSeedPromise=null,toolSeedError="";
function stopAppTools(){appToolsGeneration++;appToolsResolve?.();appToolsResolve=null;appToolsUnsubscribe?.();appToolsUnsubscribe=null;appToolsUid=null;appToolsPromise=null;appToolsReady=false;appToolsKnown=false;appToolsError=false;toolSeedError="";toolRolloutPending.clear();toolImageDrafts.clear();state.appTools=[];}
function rolloutSignature(rows){return JSON.stringify([...rows].map(r=>[r.key||r.id,r.active!==false,r.name||"",r.description||"",r.imageData||"",r.accessRoles??null,r.artworkConfigured===true]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
function syncRolloutUI(){
  if(!state.session)return;
  if(state.currentView==="home"&&!state.modal){
    renderHome();refreshHiddenToolsDialog();
  }else if(!hasFullDevAccess(state.session)){
    // Avoid remounting an active editor and losing work. Remove disabled navigation
    // immediately; subsequent navigation is checked against the live config.
    document.querySelectorAll(".vv-side-links [data-tool], .vv-mobile-navigation [data-tool]").forEach(b=>{if(!canOpenTool(state.session,b.dataset.tool))b.remove();});
    if(!canOpenTool(state.session,"weatherWatch"))document.querySelector(".vv-weather-strip")?.remove();
    const badge=document.querySelector(".notification-button");if(badge){const count=getUnreadNotificationCount();badge.innerHTML=`🔔${count?`<span>${count}</span>`:""}`;}
    const panel=document.querySelector(".notification-panel");if(panel){const holder=document.createElement("div");holder.innerHTML=renderNotificationsPanel();panel.replaceWith(holder.firstElementChild);}
  }
}
async function loadAppTools({retry=false}={}){
  const uid=state.session?.uid;
  if(!uid){stopAppTools();return;}
  if(!retry&&appToolsUid===uid&&appToolsUnsubscribe)return appToolsPromise;
  const previous=appToolsUid===uid?state.appTools:[],known=appToolsUid===uid&&appToolsKnown;stopAppTools();state.appTools=previous;appToolsKnown=known;
  const token=appToolsGeneration;appToolsUid=uid;
  let resolveReady,settled=false;appToolsPromise=new Promise(resolve=>{resolveReady=resolve;});
  const done=()=>{if(!settled){settled=true;resolveReady();}};appToolsResolve=done;
  const error=err=>{if(token!==appToolsGeneration)return;console.warn("Tool visibility updates unavailable:",err);appToolsError=true;appToolsReady=false;appToolsUnsubscribe?.();appToolsUnsubscribe=null;done();syncRolloutUI();};
  const timer=setTimeout(()=>{if(token!==appToolsGeneration||settled)return;appToolsError=true;done();syncRolloutUI();},5000);
  try{
    appToolsUnsubscribe=onSnapshot(collection(db,"appTools"),{includeMetadataChanges:true},snap=>{
      if(token!==appToolsGeneration||state.session?.uid!==uid)return;
      // Do not expose disabled tools from an incomplete cached snapshot.
      // A prior confirmed configuration remains usable while offline.
      if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites){if(snap.metadata?.fromCache&&appToolsReady){appToolsReady=false;appToolsError=true;syncRolloutUI();}return;}
      const before=rolloutSignature(state.appTools),wasReady=appToolsReady,wasError=appToolsError;
      state.appTools=snap.docs.map(d=>({id:d.id,...d.data()}));
      appToolsReady=true;appToolsKnown=true;appToolsError=false;clearTimeout(timer);
      const changed=before!==rolloutSignature(state.appTools)||wasReady!==appToolsReady||wasError;
      done();if(changed&&document.querySelector(".vv-app-layout"))syncRolloutUI();
      if(hasFullDevAccess(state.session))void initializeMissingToolSettings();
    },err=>{clearTimeout(timer);error(err);});
  }catch(err){clearTimeout(timer);error(err);}
  return appToolsPromise;
}
function mergeToolConfig(key,data){let i=state.appTools.findIndex(t=>t.id===key);if(i<0)i=state.appTools.findIndex(t=>(t.key||t.id)===key);const value={...getToolConfig(key),id:key,key,...data};if(i>=0)state.appTools[i]=value;else state.appTools.push(value);}
async function initializeMissingToolSettings(){
  if(!hasFullDevAccess(state.session)||!appToolsReady)return;
  if(toolSeedPromise)return toolSeedPromise;
  const all=[...TOOL_CATALOG,...EXTRA_TOOL_DEFAULTS],missing=all.filter(t=>Object.keys(missingToolDefaults(t,getToolConfig(t.id))).length);
  if(!missing.length){toolSeedError="";return;}
  const uid=state.session.uid;
  toolSeedPromise=(async()=>{
    try{
      const patches=await runTransaction(db,async tx=>{
        const refs=missing.map(t=>doc(db,"appTools",t.id));
        const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
        const writes=[];
        missing.forEach((tool,i)=>{
          const legacy=getToolConfig(tool.id),base=snaps[i].exists()?snaps[i].data():legacy;
          const patch=missingToolDefaults(tool,base);
          if(!snaps[i].exists()&&legacy.id&&legacy.id!==tool.id){for(const field of ["name","description","active","imageData","artworkConfigured","accessRoles"])if(Object.hasOwn(legacy,field)&&!Object.hasOwn(patch,field))patch[field]=legacy[field];}
          if(Object.keys(patch).length){tx.set(refs[i],{key:tool.id,...patch,updatedAt:serverTimestamp()},{merge:true});writes.push([tool.id,patch]);}
        });
        return writes;
      });
      if(state.session?.uid!==uid)return;
      patches.forEach(([id,patch])=>mergeToolConfig(id,patch));
      toolSeedError="";
    }catch(err){
      if(state.session?.uid===uid)toolSeedError="Could not initialize missing tool settings. Check Firebase permissions and retry.";
      console.warn("Tool settings initialization failed",err);if(state.session?.uid===uid&&state.currentView==="home"&&document.querySelector(".vv-app-layout"))syncRolloutUI();
    }finally{toolSeedPromise=null;}
  })();
  return toolSeedPromise;
}
async function toggleToolRollout(key){
  if(!hasFullDevAccess(state.session))throw Error("Only a system administrator can change rollout visibility.");
  if(!appToolsReady)throw Error("Tool visibility is unavailable. Retry or refresh first.");
  if(toolRolloutPending.has(key))return;
  const tool=TOOL_BY_ID.get(key);
  if(!tool)throw Error("Unknown tool.");
  const uid=state.session.uid,active=!isToolActive(key);toolRolloutPending.add(key);
  try{await setDoc(doc(db,"appTools",key),{key,active,updatedAt:serverTimestamp()},{merge:true});
    if(state.session?.uid!==uid)return;
    mergeToolConfig(key,{active});
    showToast(`${getToolConfig(key).name||tool.title||tool.name||key} ${active?"active for permitted users":"hidden from other users"}.`);
  }finally{toolRolloutPending.delete(key);if(state.session?.uid===uid){if(state.currentView==="home")renderHome();else if(state.currentView==="systemAdmin"||state.currentView==="admin")renderSystemAdmin();}}
}

async function loadVillageVoiceDraft() {
  try {
    const snap = await getDoc(doc(db, "villageVoice", "current"));
    state.villageVoiceDraft = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    const sessionDraft = readLocalJson(VILLAGE_VOICE_SESSION_KEY, null);
    if (sessionDraft && sessionDraft.blocks && sessionDraft.layout) {
      state.villageVoiceDraft = { ...(state.villageVoiceDraft || {}), ...sessionDraft, restoredFromSession: true };
    }
    const explicitLayout = readLocalJson(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY, null);
    if (Array.isArray(explicitLayout) && explicitLayout.length) {
      state.villageVoiceDraft = { ...(state.villageVoiceDraft || {}), layout: explicitLayout, restoredExplicitLayout: true };
    }
  } catch (err) {
    console.warn("Village Voice draft load failed", err);
    state.villageVoiceDraft = readLocalJson(VILLAGE_VOICE_SESSION_KEY, null);
  }
}

function saveVillageVoiceSessionDraft(draft = state.villageVoiceDraft) {
  if (!draft) return;
  writeLocalJson(VILLAGE_VOICE_SESSION_KEY, { ...draft, sessionSavedAt: new Date().toISOString() });
}

function clearVillageVoiceSessionDraft() {
  try { localStorage.removeItem(VILLAGE_VOICE_SESSION_KEY); } catch (err) {}
}

async function loadPrintableDrafts() {
  try {
    const ids = ["teacherBio", "doorReminders", "illnessNotice"];
    const entries = await Promise.all(ids.map(async id => {
      const snap = await getDoc(doc(db, "printables", id));
      return [id, snap.exists() ? { id: snap.id, ...snap.data() } : null];
    }));
    state.printableDrafts = Object.fromEntries(entries);
  } catch (err) {
    console.warn("Printable drafts load failed", err);
    state.printableDrafts = {};
  }
}

async function loadIllnessNoticeTemplates() {
  try {
    const snap = await getDocs(collection(db, "illnessNoticeTemplates"));
    state.illnessNoticeTemplates = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b)=>String(a.title||"").localeCompare(String(b.title||"")));
  } catch (err) {
    state.illnessNoticeTemplates = [];
  }
}

function userSchoolMatchesScope(schoolIds = [], user = state.session) {
  const scopedIds = Array.isArray(schoolIds) ? schoolIds.filter(Boolean) : [];
  if (!scopedIds.length) return isSystemAdmin(user);
  if (isSystemAdmin(user) && !(user?.uid === state.session?.uid && devPreviewActive() && state.devViewSchoolId)) return true;
  const userIds = getUserSchoolIds(user);
  if (!userIds.length) return false;
  return scopedIds.some(id => userIds.includes(id));
}

function userMatchesNotification(n) {
  if (!state.session) return false;
  if (n.toUids?.includes(state.session.uid)) return true;
  if (!userSchoolMatchesScope(n.schoolIds || (n.schoolId ? [n.schoolId] : []), state.session)) return false;
  if ((n.toUids || []).includes(state.session.uid)) return true;
  const roleKeys = getUserRoleKeys(state.session);
  const position = state.session.teamPosition || state.session.position || "";
  return (n.toRoles || []).some(r => roleKeys.includes(normalizeRoleKey(r))) || (position && (n.toPositions || []).includes(position));
}

let notificationUnsubscribe=null,notificationSubscriberUid=null,notificationReady=null,notificationRows=[],notificationProblem=false;
function stopNotifications(){notificationUnsubscribe?.();notificationUnsubscribe=null;notificationSubscriberUid=null;notificationReady=null;notificationRows=[];notificationProblem=false;state.notifications=[];}
function syncNotificationRows(){
  const uid=state.session?.uid;
  state.notifications=notificationRows.filter(n=>!n.cleared&&!n.clearedBy?.includes(uid)&&notificationSettingEnabled(state.session,n.toolKey||n.tool)&&notificationAllowedForUser(state.session,n.toolKey||n.tool));
  const badge=document.querySelector(".notification-button");
  if(badge){const count=getUnreadNotificationCount();badge.innerHTML=`🔔${count?`<span>${count}</span>`:""}`;badge.setAttribute("aria-label",count?`Notifications, ${count} unread`:"Notifications");}
  if(state.notificationsOpen){const panel=document.querySelector(".notification-panel");if(panel){const tmp=document.createElement("div");tmp.innerHTML=renderNotificationsPanel();panel.replaceWith(tmp.firstElementChild);}}
}
function watchNotifications(){
  const uid=state.session?.uid;
  if(!uid||state.session.pilotEnabled&&!state.session.passwordSet)return Promise.resolve();
  if(notificationSubscriberUid===uid&&notificationUnsubscribe){syncNotificationRows();return notificationReady;}
  stopNotifications();notificationSubscriberUid=uid;
  let ready;notificationReady=new Promise(resolve=>{ready=resolve;});
  const timer=setTimeout(ready,5000);
  notificationUnsubscribe=onSnapshot(query(collection(db,"pilotInbox",uid,"items"),where("cleared","==",false),orderBy("createdAt","desc"),limit(40)),snap=>{
    clearTimeout(timer);ready();
    if(state.session?.uid!==uid)return;
    notificationProblem=false;
    notificationRows=snap.docs.map(d=>({id:d.id,...d.data()}));syncNotificationRows();
  },err=>{clearTimeout(timer);ready();console.warn("Notification inbox unavailable",err);notificationUnsubscribe=null;notificationSubscriberUid=null;notificationProblem=true;syncNotificationRows();});
  return notificationReady;
}
async function loadNotifications(){await watchNotifications();}
function inboxRef(uid,id){return doc(db,"pilotInbox",uid,"items",id);}
async function setNotificationRead(n,clear=false){
  if(!n)return;
  const uid=state.session.uid;
  await updateDoc(inboxRef(uid,n.id),{readBy:arrayUnion(uid),...(clear?{clearedBy:arrayUnion(uid),cleared:true}:{})});
  notificationRows=notificationRows.map(x=>x.id===n.id?{...x,readBy:[uid],...(clear?{clearedBy:[uid],cleared:true}:{})}:x);syncNotificationRows();
}
async function createNotification(payload){
  const key=payload.toolKey||payload.tool||"";
  const recipients=state.users.filter(u=>u.uid!==state.session?.uid&&u.active!==false&&notificationAllowedForUser(u,key)&&notificationSettingEnabled(u,key)&&
    ((payload.toUids||[]).includes(u.uid)||((payload.schoolIds||[]).some(s=>getUserSchoolIds(u).includes(s))&&((payload.toRoles||[]).some(r=>getUserRoleKeys(u).includes(normalizeRoleKey(r)))||(payload.toPositions||[]).includes(u.teamPosition)))));
  await Promise.all([...new Map(recipients.map(u=>[u.uid,u])).values()].map(u=>setDoc(doc(collection(db,"pilotInbox",u.uid,"items")),{...payload,recipientUid:u.uid,senderUid:state.session.uid,cleared:false,createdAt:serverTimestamp()})));
}
function moneyRecipientEligible(u,req,event){
  if(!u||u.active===false||u.uid===state.session?.uid||((leaderPilotEnabled||state.session?.pilotEnabled)&&!u.pilotEnabled))return false;
  if(!notificationSettingEnabled(u,"moneyRequests")||!notificationAllowedForUser(u,"moneyRequests"))return false;
  if(!isSystemAdmin(u)&&(!isToolActive("moneyRequests")||!hasConfiguredToolAccess(u,"moneyRequests")))return false;
  if(["denied","receipt","ownerApproved"].includes(event)&&u.uid===req.submittedByUid&&hasToolPermission(u,"moneyRequests","submit"))return true;
  const permission=({submitted:"approvePending",resubmitted:"approvePending",dosoApproved:"processApproved",ownerApproved:"addReceipts"})[event];
  return !!permission&&userSchoolMatchesScope([req.requestSchoolId],u)&&hasToolPermission(u,"moneyRequests",permission);
}
async function sendMoneyEvent(req,event,eventId){
  const titles={submitted:"New money request",resubmitted:"Money request resubmitted",dosoApproved:"PO ready for owner approval",ownerApproved:"Money request approved",denied:"Money request denied",receipt:"Receipt added"};
  const recipients=[...new Map(state.users.filter(u=>moneyRecipientEligible(u,req,event)).map(u=>[u.uid,u])).values()];
  const results=await Promise.allSettled(recipients.map(u=>{
    const targetTab=event==="dosoApproved"?"pendingOwner":event==="submitted"||event==="resubmitted"?"pendingDoso":event==="ownerApproved"&&u.uid!==req.submittedByUid?"receipts":"myRequests";
    return setDoc(inboxRef(u.uid,eventId),{recipientUid:u.uid,senderUid:state.session.uid,requestId:req.id,eventId,event,toolKey:"moneyRequests",targetTab,title:titles[event],body:"Open Money Requests to review the update.",schoolIds:[req.requestSchoolId],cleared:false,createdAt:serverTimestamp()});
  }));
  const failures=results.filter(x=>x.status==="rejected");if(failures.length)console.warn("Some money request alerts failed",failures.map(x=>x.reason));
  return failures.length;
}
async function finishMoneyMutation(message,alertFailures=0){
  try{await loadMoneyRequests();}catch(err){console.warn("Request committed but refresh failed",err);message+=" Refresh the queue to see the latest data.";}
  if(alertFailures)message+=` ${alertFailures} alert(s) could not be delivered. The request was saved; notify the approver directly.`;
  renderMoneyRequestsTool();showToast(message);
}

async function loadCampusEnrollments() {
  if(restrictedPilot()){
    const snaps=await Promise.all(allowedSchoolIds().map(id=>getDoc(doc(db,"campusEnrollments",id))));
    state.campusEnrollments=Object.fromEntries(snaps.filter(x=>x.exists()).map(d=>[d.id,d.data()]));return;
  }
  const snap=await getDocs(collection(db,"campusEnrollments"));
  state.campusEnrollments=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));
}

function pilotBudgetView(user,revision){
  const schools=allowedSchoolIds(user),allowedBySchool=Object.fromEntries(schools.map(id=>[id,{}]));
  const codes=state.budgetCodes.filter(c=>c.active!==false&&canUseBudgetCode(c,user)).flatMap(c=>{
    const schoolIds=schools.filter(id=>budgetCodeAppliesToSchool(c,id));
    if(!schoolIds.length)return [];
    for(const id of schoolIds)allowedBySchool[id][String(c.code||"")]=String(c.category||"");
    return [{id:c.id,code:c.code||"",category:c.category||"",active:true,allSchools:false,schoolIds,access:{[normalizeRoleKey(user.role)]:["__any__"]},budgetFormula:c.budgetFormula||"",monthlyRollover:!!c.monthlyRollover,startingBalances:Object.fromEntries(Object.entries(c.startingBalances||{}).filter(([id])=>schoolIds.includes(id)))}];
  });
  return {revision,roleId:user.roleId,teamPosition:user.teamPosition||"",schoolIds:user.schoolIds||[],codes,allowedBySchool};
}
async function invalidatePilotBudgetViews(){
  if(!leaderPilotEnabled||!hasFullDevAccess(state.session))return;
  await setDoc(doc(db,"pilotSettings","finance"),{revision:crypto.randomUUID()});
}
async function publishPilotBudgetViews(){
  if(!leaderPilotEnabled||!hasFullDevAccess(state.session))return;
  await Promise.all([loadAllUsers(),loadBudgetCodes()]);
  const revision=crypto.randomUUID();
  await setDoc(doc(db,"pilotSettings","finance"),{revision});
  await Promise.all(state.users.filter(u=>u.pilotEnabled&&!isSystemAdmin(u)).map(u=>setDoc(doc(db,"pilotBudgetViews",u.uid),pilotBudgetView(u,revision))));
}
async function loadBudgetCodes() {
  if(restrictedPilot()){
    const snap=await getDoc(doc(db,"pilotBudgetViews",state.session.uid));
    state.budgetCodes=snap.exists()?(snap.data().codes||[]):[];
    return;
  }
  const snap = await getDocs(collection(db, "budgetCodes"));
  state.budgetCodes = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(c => c.active !== false)
    .sort((a,b)=>String(a.category||"").localeCompare(String(b.category||"")));
}

async function readUser(uid) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return { uid: snap.id, ...snap.data() };
}

async function createAudit(action, details = {}) {
  try {
    const id = crypto.randomUUID();
    await setDoc(doc(db, "auditLogs", id), {
      action,
      actorUid: state.session?.uid || null,
      details,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Audit log failed", err);
  }
}

function getSecondaryAuth() {
  const name = "SecondaryUserCreator";
  const secondaryApp = getApps().find(a => a.name === name) || initializeApp(firebaseConfig, name);
  return getAuth(secondaryApp);
}

async function createFirebaseUserWithoutSwitchingSession(email, password) {
  const secondaryAuth = getSecondaryAuth();
  const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  await signOut(secondaryAuth);
  return cred.user.uid;
}

function generateFakeEmail(firstName, lastName) {
  const base = `${safeLower(firstName)}${safeLower(lastName)}` || "user";
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base}${suffix}@${SYSTEM_EMAIL_DOMAIN}`;
}

async function loginUser(user, credential, stayLoggedIn = false) {
  await applyLoginPersistence(stayLoggedIn);
  setStayLoggedInPreference(stayLoggedIn);
  if(user.pilotEnabled)throw Error("Use Employee ID sign-in for your invitation or password.");
  if (user.passwordSet) {
    await signInWithEmailAndPassword(auth, user.fakeEmail, credential);
    const fresh = await readUser(user.uid);
    state.session = fresh;
    rememberPickedUser(fresh);
    state.modal = null;
    await refreshSessionData();
    renderHome();
    return;
  }

  if (String(user.pin) !== String(credential)) {
    throw new Error("Incorrect PIN.");
  }

  await applyLoginPersistence(stayLoggedIn);
  await signInWithEmailAndPassword(auth, user.fakeEmail, DEFAULT_AUTH_PASSWORD);
  const fresh = await readUser(user.uid);
  state.session = fresh;
  rememberPickedUser(fresh);
  await refreshSessionData();

  if (fresh.pinResetRequired || credential === "0000" || fresh.onboardingRequired === true) {
    state.modal = null;
    state.onboardingStep = Math.max(0, ONBOARDING_STEPS.findIndex((_,i)=>!(fresh.onboardingPrototypeSteps||[]).includes(i)));
    renderOnboardingPage();
    return;
  }

  if ((fresh.passwordRequired || roleRequiresPassword(getPrimaryRole(fresh))) && !fresh.passwordSet) {
    state.modal = { type: "forcePasswordSetup" };
    renderHome();
    return;
  }

  state.modal = null;
  renderHome();
}


async function logout() {
  closeHiddenToolsDialog();setFavoriteMode(false);
  villageForms.clearCache();
  stopNotifications(); stopAppTools(); musicTool.close(); notesTool.close(); linksTool.close(); huddle.stopWatch(); weatherUnsubscribe?.(); weatherUnsubscribe=null; weatherRecord=null; weatherSelectedSchool=""; adminDataLoadedAt=0; state.curriculumLoadedAt=0;
  await signOut(auth).catch(() => {});
  state.session = null;
  state.modal = null;
  await refreshLandingData();
  render();
}

async function saveNewPassword(password) {
  if (!auth.currentUser) throw new Error("No signed in Firebase user.");
  await updatePassword(auth.currentUser, password);
  await updateDoc(doc(db, "users", state.session.uid), {
    passwordRequired: true,
    passwordSet: true,
    updatedAt: serverTimestamp()
  });
  await createAudit("passwordSet", { uid: state.session.uid });
  state.session = await readUser(state.session.uid);
  state.modal = null;
  showToast("Password saved. Future logins will use password only.");
}

async function saveNewPin(pin) {
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be exactly 4 digits.");
  const nextUser = { ...(state.session || {}), pin, pinResetRequired: false };
  await updateDoc(doc(db, "users", state.session.uid), {
    pin,
    pinResetRequired: false,
    onboardingRequired: !isOnboardingComplete(nextUser),
    updatedAt: serverTimestamp()
  });
  await createAudit("pinChanged", { uid: state.session.uid });
  state.session = await readUser(state.session.uid);
  state.modal = null;
  showToast("PIN updated.");
}


function getFormSchoolIds(form) {
  return Array.from(form.querySelectorAll('input[name="schoolIds"]:checked')).map(i => i.value);
}

function getFormRole(form) {
  return form.role?.value || "teacher";
}

function getFormRoles(form) {
  return [getFormRole(form)];
}

async function updateSchool(form) {
  const schoolId = state.modal.school.id;
  await updateDoc(doc(db, "schools", schoolId), {
    name: form.name.value.trim(),
    code: form.code.value.trim(),
    address: form.address.value.trim(),
    phone: form.phone.value.trim(),
    updatedAt: serverTimestamp()
  });
  state.modal = null;
  showToast("School updated.");
}

async function updateAppUser(form) {
  const uid = state.modal.user.uid;
  const employeeId = cleanEmployeeId(form.employeeId?.value);
  if (!employeeId) throw new Error("Assign an employee ID before saving.");
  await assertEmployeeIdAvailable(employeeId, uid);
  const firstName = form.firstName.value.trim();
  const lastName = form.lastName.value.trim();
  const usedName = form.usedName?.value?.trim() || `${firstName} ${lastName}`;
  const profileImageData = form.profileImageData?.value || state.modal.user.profileImageData || "";
  const role = getFormRole(form);
  const roles = [role];
  const teamPosition = form.teamPosition?.value?.trim() || "Unassigned";
  const schoolIds = getFormSchoolIds(form);
  const existing=state.modal.user;
  if(existing.pilotEnabled){
    requirePilotAdmin();
    if(employeeId!==existing.employeeId)throw Error("Changing a pilot employee ID requires a verified account migration.");
    const r=state.roles.find(x=>x.key===role);
    if(!r||!schoolIds.length)throw Error("Choose an active role and assigned school.");
    if(uid!==state.session.uid && isSystemAdmin({role:r.key,roles:[r.key,r.name]}))throw Error("System admin enrollment is not part of this pilot.");
    const patch={firstName,lastName,usedName,displayName:`${firstName} ${lastName.slice(0,1)}.`,role,roles,roleId:r.id,teamPosition,schoolIds,updatedAt:serverTimestamp()};
    await loadBudgetCodes();const finance=await getDoc(doc(db,"pilotSettings","finance"));if(!finance.exists())throw Error("Publish pilot budget views first.");
    await runTransaction(db,async tx=>{tx.update(doc(db,"users",uid),patch);tx.set(doc(db,"pilotMembers",uid),pilotMemberRecord({...existing,...patch}));tx.set(doc(db,"pilotBudgetViews",uid),pilotBudgetView({...existing,...patch},finance.data().revision));});
    state.modal=null;showToast("Pilot account permissions updated.");return;
  }
  /* Team position can remain Unassigned until onboarding is complete. */

  await updateDoc(doc(db, "users", uid), {
    firstName,
    lastName,
    displayName: `${firstName} ${lastName.slice(0, 1)}.`,
    usedName,
    profileImageData,
    employeeId,
    accountType: "team",
    ...(form.querySelector('[name="leaderSummary"]') ? { leaderSummary: form.leaderSummary.value.trim() } : {}),
    pin: form.pin.value.trim(),
    pinResetRequired: form.pin.value.trim() === "0000",
    onboardingRequired: form.pin.value.trim() === "0000" ? true : (state.modal.user?.onboardingRequired || false),
    teamPosition,
    role,
    roles,
    schoolIds,
    defaultCampusCareBuildingId: form.defaultCampusCareBuildingId?.value || "",
    defaultCampusCareSublocation: form.defaultCampusCareSublocation?.value?.trim() || "",
    passwordRequired: roleRequiresPassword(role),
    updatedAt: serverTimestamp()
  });

  state.modal = null;
  showToast("User updated.");
}


function makeSlug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function addPosition(form) {
  const house = form.house.value.trim();
  const classNumber = form.classNumber.value.trim();
  if (!house) throw new Error("House / position name is required.");

  const name = classNumber ? `${house} ${classNumber}` : house;

  await setDoc(doc(collection(db, "positions")), {
    name,
    house,
    classNumber,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  state.modal = null;
  showToast("Position added.");
}

async function updatePosition(form) {
  const positionId = state.modal.position.id;
  const house = form.house.value.trim();
  const classNumber = form.classNumber.value.trim();
  if (!house) throw new Error("House / position name is required.");

  const name = classNumber ? `${house} ${classNumber}` : house;

  await updateDoc(doc(db, "positions", positionId), {
    name,
    house,
    classNumber,
    updatedAt: serverTimestamp()
  });
  state.modal = null;
  showToast("Position updated.");
}

async function deletePosition(positionId) {
  await updateDoc(doc(db, "positions", positionId), {
    active: false,
    updatedAt: serverTimestamp()
  });
  showToast("Position hidden.");
}

async function addRole(form) {
  const name = form.name.value.trim();
  const key = makeSlug(form.key.value.trim() || name);
  if (!name || !key) throw new Error("Role name and key are required.");
  await setDoc(doc(collection(db, "roles")), {
    name,
    key,
    description: form.description.value.trim(),
    active: true,
    permissions: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  state.modal = null;
  showToast("Role added.");
}

async function updateRole(form) {
  const roleId = state.modal.role.id;
  await updateDoc(doc(db, "roles", roleId), {
    name: form.name.value.trim(),
    key: makeSlug(form.key.value.trim()),
    description: form.description.value.trim(),
    updatedAt: serverTimestamp()
  });
  state.modal = null;
  showToast("Role updated.");
}

async function savePermissionsMatrix(form) {
  // Only save the tool sections that are currently present in the form.
  // The permissions UI renders one tool accordion at a time, so rebuilding every
  // tool from the visible form would accidentally turn all hidden tools off.
  const touchedToolKeys = new Set();
  Array.from(form.querySelectorAll('[name^="roleperm__"], [name^="rolepos__"]')).forEach(input => {
    const parts = String(input.name || "").split("__");
    if (parts.length >= 4) touchedToolKeys.add(parts[2]);
  });
  if (state.expandedPermissionToolKey) touchedToolKeys.add(state.expandedPermissionToolKey);

  const toolsToSave = PERMISSION_TOOLS.filter(tool => touchedToolKeys.has(tool.key));

  const updates = state.roles.map(role => {
    const nextPermissions = { ...(role.permissions || {}) };

    toolsToSave.forEach(tool => {
      nextPermissions[tool.key] = { ...(nextPermissions[tool.key] || {}) };

      (tool?.permissions || []).forEach(permission => {
        const enabled = !!form.querySelector(`[name="roleperm__${role.id}__${tool.key}__${permission.key}"]`)?.checked;
        const positions = Array.from(form.querySelectorAll(`[name="rolepos__${role.id}__${tool.key}__${permission.key}"]:checked`)).map(input => input.value);

        nextPermissions[tool.key][permission.key] = {
          enabled,
          positions: positions.length ? positions : ["__any__"]
        };
      });
    });

    return updateDoc(doc(db, "roles", role.id), {
      permissions: nextPermissions,
      updatedAt: serverTimestamp()
    });
  });

  await Promise.all(updates);
  showToast("Permissions saved.");
}

async function deleteRole(roleId) {
  await updateDoc(doc(db, "roles", roleId), {
    active: false,
    updatedAt: serverTimestamp()
  });
  showToast("Role hidden.");
}



function collectMoneyRequestFields(form) {
  const rows = Array.from(form.querySelectorAll(".request-field-row"));
  return rows.map((row, index) => ({
    label: row.querySelector('[name="fieldLabel"]').value.trim(),
    type: row.querySelector('[name="fieldType"]').value,
    required: row.querySelector('[name="fieldRequired"]').checked,
    order: index + 1
  })).filter(f => f.label);
}



function hasToolPermission(user, toolKey, permissionKey) {
  if (isSystemAdmin(user) && !devPreviewActive()) return true;
  user = getPermissionUser(user);

  const roleKeys = [
    normalizeRoleKey(getPrimaryRole(user)),
    ...(Array.isArray(user?.roles) ? user.roles.map(normalizeRoleKey) : [])
  ].filter(Boolean);

  const role = (user?.roleId && !(devPreviewActive() && user.uid===state.session?.uid) ? state.roles.find(r=>r.id===user.roleId) : state.roles.find(r => {
    const key = normalizeRoleKey(r.key);
    const name = normalizeRoleKey(r.name);
    return roleKeys.includes(key) || roleKeys.includes(name);
  }));


  if (!role) return false;

  const permission = role.permissions?.[toolKey]?.[permissionKey];

  if (!permission?.enabled) return false;

  const requiredPositions = permission.positions || [];

  if (!requiredPositions.length || requiredPositions.includes("__any__")) {
    return true;
  }

  return requiredPositions.includes(user.teamPosition);
}

// Explicit access is stored in appTools.accessRoles (stable Firestore role IDs).
// Null/absent preserves the pre-v325 behavior until the administrator configures it.
function legacyToolAllowed(user,key){
  const viewed=getPermissionUser(user),roles=getUserRoleKeys(viewed),team=user?.accountType!=="family";
  const perm=(...parts)=>parts.some(part=>hasToolPermission(user,key,part));
  const common=roles.some(r=>["teacher","mentor","leader","owner","admin","systemadmin","dev"].includes(r));
  switch(key){
    case "maps":case "music":case "notes":case "links":case "villageForms":case "huddle":case "weatherWatch":return team;
    case "spaces":return canUseSystemAdmin(user);
    case "events":return team&&(perm("view","manage")||(roles.some(r=>["leader","owner","admin","systemadmin"].includes(r))&&!state.roles.some(role=>roles.includes(normalizeRoleKey(role.key||role.name))&&role.permissions?.events)));
    case "moneyRequests":return perm("submit","approvePending","processApproved","addReceipts");
    case "campusCares":return perm("submit","assigned","viewAll","manage");
    case "appCamera":case "photoPrint":return perm("use")||common;
    case "coreChampion":return perm("vote","manage")||roles.includes("teacher")||roles.includes("mentor");
    case "villageVoice":return perm("editFlyer");
    case "curriculum":return perm("viewThemes","viewOle","submitFeedback")||common;
    default:return false;
  }
}
function roleIdsForToolUser(user){
  const viewed=getPermissionUser(user);
  const keys=new Set([viewed?.role,...(Array.isArray(viewed?.roles)?viewed.roles:[]),...(Array.isArray(viewed?.roleKeys)?viewed.roleKeys:[])].filter(Boolean).map(normalizeRoleKey));
  if(viewed?.roleId && !(devPreviewActive() && viewed.uid===state.session?.uid))return state.roles.some(r=>r.id===viewed.roleId)?[viewed.roleId]:[];
  return state.roles.filter(r=>[r.id,r.key,r.name].some(v=>keys.has(normalizeRoleKey(v)))).map(r=>r.id);
}
function hasConfiguredToolAccess(user,key){
  const allow=getToolConfig(key).accessRoles;
  if(!Array.isArray(allow))return legacyToolAllowed(user,key);
  // Staff workspace tools with school/private account boundaries must not be
  // made available to family-portal sessions via the home visibility setting.
  if(user?.accountType==="family")return false;
  return roleIdsForToolUser(user).some(id=>allow.includes(id));
}
function getAvailableTools(user){
  if(!user)return [];
  if(hasFullDevAccess(user))return [...TOOL_CATALOG];
  if(!appToolsKnown)return [];
  return TOOL_CATALOG.filter(t=>(!restrictedPilot(user)||t.id==="moneyRequests")&&isToolActive(t.id)&&hasConfiguredToolAccess(user,t.id)&&(t.id!=="moneyRequests"||legacyToolAllowed(user,t.id)));
}

function calculateBudgetFormula(formula, enrollment) {
  const source = String(formula || "").replace(/\s+/g, "");
  if (!source) return null;
  const tokens = source.match(/enrollment|(?:\d+(?:\.\d+)?|\.\d+)|[()+\-*/]/g) || [];
  if (tokens.join("") !== source) return null;
  let i = 0;
  function factor() {
    if (tokens[i] === "-") { i++; return -factor(); }
    if (tokens[i] === "+") { i++; return factor(); }
    if (tokens[i] === "(") { i++; const x = expression(); if (tokens[i++] !== ")") throw Error("Parentheses"); return x; }
    const t = tokens[i++];
    if (t === "enrollment") return enrollment;
    if (t == null || !Number.isFinite(Number(t))) throw Error("Number");
    return Number(t);
  }
  function term() { let x = factor(); while (tokens[i] === "*" || tokens[i] === "/") { const op = tokens[i++]; const y = factor(); x = op === "*" ? x * y : x / y; } return x; }
  function expression() { let x = term(); while (tokens[i] === "+" || tokens[i] === "-") { const op = tokens[i++]; const y = term(); x = op === "+" ? x + y : x - y; } return x; }
  try { const result = expression(); return i === tokens.length && Number.isFinite(result) && result >= 0 ? Math.round(result * 100) / 100 : null; } catch { return null; }
}
function readBudgetSettings(form) {
  const formula = form.budgetFormula?.value.trim() || "";
  if (formula && calculateBudgetFormula(formula, 100) === null) throw Error("Invalid budget formula. Use enrollment, numbers, +, -, *, /, and parentheses.");
  return { budgetFormula: formula, monthlyRollover: !!form.monthlyRollover?.checked };
}
function getCampusEnrollment(schoolId) { return Math.max(0, Number(state.campusEnrollments[schoolId]?.enrollment || 0)); }
function getMonthlyBudgetAllocation(code, schoolId) { return calculateBudgetFormula(code?.budgetFormula, getCampusEnrollment(schoolId)); }
// Each campus/code has a manually established starting remaining balance.
// At the first day of each subsequent month, add that month's allocation if rollover
// is enabled; approved spending after the starting point reduces the balance.
function budgetRequestDate(req) {
  const raw = req.ownerApprovedAt || req.createdAt;
  if (raw?.toDate) return raw.toDate();
  if (raw?.seconds) return new Date(raw.seconds * 1000);
  if (req.todayDate) { const d = new Date(req.todayDate + "T12:00:00"); if (!isNaN(d)) return d; }
  return null;
}
function getBudgetBalance(code, schoolId) {
  const monthly = getMonthlyBudgetAllocation(code, schoolId);
  if (monthly === null) return null;
  const now = new Date();
  const savedAnchor = code?.startingBalances?.[schoolId];
  // Without a manual starting amount, start with this month's calculated allocation.
  // The default is implicit, so a manually set starting balance always takes precedence.
  const anchor = savedAnchor && savedAnchor.remaining !== '' && savedAnchor.remaining != null
    && Number.isFinite(Number(savedAnchor.remaining)) && /^\d{4}-\d{2}$/.test(savedAnchor.month || '')
    ? savedAnchor
    : {remaining:monthly, month:now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0'), setAt:new Date(now.getFullYear(),now.getMonth(),1).toISOString()};
  const [startYear,startMonth] = anchor.month.split("-").map(Number);
  const months = (now.getFullYear()-startYear)*12 + (now.getMonth()+1-startMonth);
  if (months < 0) return {monthly,remaining:null,uninitialized:true};
  const rollover = !!code.monthlyRollover;
  const periodStart = rollover ? new Date(startYear,startMonth-1,1) : new Date(now.getFullYear(),now.getMonth(),1);
  const anchorTime = anchor.setAt?.toDate ? anchor.setAt.toDate() : (anchor.setAt?.seconds ? new Date(anchor.setAt.seconds*1000) : new Date(anchor.setAt || periodStart));
  const spendFrom = new Date(Math.max(periodStart.getTime(),anchorTime.getTime()));
  let spent = 0;
  for (const req of state.moneyRequests || []) {
    if (req.requestSchoolId !== schoolId) continue;
    if (normalizeMoneyRequestStatus(req.status) !== "finalApproved") continue;
    const date = budgetRequestDate(req);
    if (!date || date < spendFrom || date > now) continue;
    spent += (req.items || []).filter(item => String(item.budgetCode || "").trim().toLowerCase() === String(code.code || "").trim().toLowerCase()).reduce((sum,item)=>sum+moneyAmountFromItem(item),0);
  }
  // The manually entered figure is the remaining balance at the moment it is set,
  // so the initial month's allocation is already included in it.
  const base = rollover ? Number(anchor.remaining) + months*monthly : (months===0 ? Number(anchor.remaining) : monthly);
  return {monthly,remaining:Math.round((base-spent)*100)/100,uninitialized:false};
}
function renderBudgetBalanceForCode(code) {
  const schools = state.schools.filter(sc => budgetCodeAppliesToSchool(code,sc.id));
  return `<details class="vv-budget-details"><summary>View budget amounts</summary>${schools.map(sc=>{
    const balance=getBudgetBalance(code,sc.id);
    return `<div class="vv-budget-mini-row"><span class="vv-budget-campus-name">${escapeHtml(sc.name)}</span><span>Monthly <strong>${balance?formatCurrency(balance.monthly):'—'}</strong></span><span>Total remaining <strong>${balance?.remaining!=null?formatCurrency(balance.remaining):'Set starting balance'}</strong></span></div>`;
  }).join("")}</details>`;
}
function renderCampusEnrollmentManager() {
  return `<div class="card subtle-card"><h3>Campus enrollment</h3><p class="helper">The DOSO enters enrollment for their assigned campus. All monthly budget formulas use this number. Historical monthly snapshots are not yet implemented.</p><div class="grid two">${state.schools.filter(sc => allowedSchoolIds().includes(sc.id)).map(sc => `<form class="card" data-enrollment-form><input type="hidden" name="schoolId" value="${escapeHtml(sc.id)}"/><label>${escapeHtml(sc.name)}<input name="enrollment" type="number" min="0" step="1" required value="${getCampusEnrollment(sc.id)}" /></label><button type="submit">Save enrollment</button></form>`).join("")}</div></div>`;
}
async function addBudgetCode(form) {
  await invalidatePilotBudgetViews();
  const schoolIds = Array.from(form.querySelectorAll('[name="budgetSchoolIds"]:checked')).map(i => i.value);
  const allSchools = form.allSchools?.checked !== false;
  await setDoc(doc(collection(db, "budgetCodes")), {
    code: form.code.value.trim(),
    category: form.category.value.trim(),
    ...readBudgetSettings(form),
    access: readBudgetAccess(form),
    allSchools,
    schoolIds: allSchools ? [] : schoolIds,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await publishPilotBudgetViews();
  showToast("Budget code added.");
}

async function updateBudgetCode(form) {
  const schoolIds = Array.from(form.querySelectorAll('[name="budgetSchoolIds"]:checked')).map(i => i.value);
  const allSchools = form.allSchools?.checked !== false;
  const oldCode = state.modal.budgetCode;
  const startingBalances = {...(oldCode.startingBalances || {})};
  const now = new Date();
  for (const school of state.schools) {
    const field = form.elements.namedItem(`startingBalance_${school.id}`);
    if (!field || !String(field.value).trim()) continue;
    const amount = Number(field.value);
    if (!Number.isFinite(amount) || amount < 0) throw Error("Starting remaining budget must be a nonnegative amount.");
    if (Number(startingBalances[school.id]?.remaining) !== amount || !startingBalances[school.id]) {
      startingBalances[school.id] = {remaining:amount,month:now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0"),setAt:now.toISOString()};
    }
  }
  await invalidatePilotBudgetViews();
  await updateDoc(doc(db, "budgetCodes", state.modal.budgetCode.id), {
    startingBalances,
    code: form.code.value.trim(),
    category: form.category.value.trim(),
    ...readBudgetSettings(form),
    access: readBudgetAccess(form),
    allSchools,
    schoolIds: allSchools ? [] : schoolIds,
    updatedAt: serverTimestamp()
  });
  await publishPilotBudgetViews();
  showToast("Budget code updated.");
}

async function hideBudgetCode(id) {
  await invalidatePilotBudgetViews();
  await updateDoc(doc(db, "budgetCodes", id), {
    active: false,
    updatedAt: serverTimestamp()
  });

  await publishPilotBudgetViews();
  showToast("Budget code hidden.");
}

async function addMoneyRequestType(form) {
  const name = form.name.value.trim();
  if (!name) throw new Error("Request type name is required.");

  await setDoc(doc(collection(db, "moneyRequestTypes")), {
    name,
    fields: collectMoneyRequestFields(form),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  state.modal = null;
  showToast("Request type added.");
}

async function updateMoneyRequestType(form) {
  const requestTypeId = state.modal.requestType.id;

  await updateDoc(doc(db, "moneyRequestTypes", requestTypeId), {
    name: form.name.value.trim(),
    fields: collectMoneyRequestFields(form),
    updatedAt: serverTimestamp()
  });

  state.modal = null;
  showToast("Request type updated.");
}

async function hideMoneyRequestType(id) {
  await updateDoc(doc(db, "moneyRequestTypes", id), {
    active: false,
    updatedAt: serverTimestamp()
  });

  showToast("Request type hidden.");
}
async function addSchool(form) {
  const name = form.name.value.trim();
  const code = form.code.value.trim().toUpperCase();
  if (!name || !code) throw new Error("School name and code are required.");
  const id = crypto.randomUUID();
  await setDoc(doc(db, "schools", id), {
    name,
    code,
    address: form.address.value.trim(),
    phone: form.phone.value.trim(),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await createAudit("schoolCreated", { schoolId: id, code });
  await loadSchools();
  state.modal = null;
  showToast("School added.");
}

async function verifyCurrentLeaderPasswordIfNeeded(form) {
  const makingLeader = !!form.isLeader?.checked;
  if (!makingLeader) return;
  const password = form.leaderPassword?.value || "";
  if (!password) throw new Error("Enter your password before creating a leader account.");
  if (!state.session?.fakeEmail) throw new Error("Your leader account does not have a login email saved, so password confirmation could not run.");
  await signInWithEmailAndPassword(auth, state.session.fakeEmail, password);
}

function selectedNewUserRole(form) {
  return form.isLeader?.checked ? "leader" : "teacher";
}

function cleanEmployeeId(raw) {
  const id = String(raw ?? '').trim();
  if (id && !/^\d+$/.test(id)) throw new Error('Employee ID must contain digits only.');
  if (id.length > 24) throw new Error('Employee ID cannot exceed 24 digits.');
  return id;
}
async function assertEmployeeIdAvailable(employeeId, excludeUid = '') {
  if (!employeeId) return;
  const snap = await getDocs(query(collection(db, 'users'), where('employeeId', '==', employeeId)));
  if (snap.docs.some(d => d.id !== excludeUid)) throw new Error('This employee ID is already assigned to another team member.');
}
async function loginWithEmployeeId(form) {
  const employeeId=cleanEmployeeId(form.employeeId.value);
  if(!employeeId)throw Error("Enter your employee ID.");
  await readPilotMode();
  let directory;
  try{directory=await getDoc(doc(db,"pilotLogin",employeeId));}catch(err){if(leaderPilotEnabled)throw Error("Sign-in is unavailable. Contact your administrator.");}
  if(directory?.exists()){
    const {authEmail}=directory.data();
    await applyLoginPersistence(!!form.stayLoggedIn?.checked);
    setStayLoggedInPreference(!!form.stayLoggedIn?.checked);
    try{
      const result=await signInWithEmailAndPassword(auth,authEmail,form.credential.value);
      const profile=await readUser(result.user.uid);
      if(!profile||profile.active===false||!profile.pilotEnabled||profile.employeeId!==employeeId)throw Error("Account not available");
      state.session=profile;state.modal=null;
      if(!profile.passwordSet){renderPilotPasswordSetup();return;}
      await refreshSessionData();renderHome();return;
    }catch(err){ await signOut(auth).catch(()=>{});state.session=null;throw Error("Sign-in failed. Check your employee ID and password, or contact your administrator.");}
  }
  if(leaderPilotEnabled)throw Error("Sign-in failed. Check your employee ID or contact your administrator.");
  // Retained only for the existing testing environment before the pilot rules are deployed.
  const matches=await getDocs(query(collection(db,"users"),where("employeeId","==",employeeId)));
  const users=matches.docs.map(d=>({uid:d.id,...d.data()})).filter(u=>u.active!==false&&u.accountType!=="family");
  if(users.length!==1)throw Error("Employee ID not available. Contact your administrator.");
  if(users[0].pilotEnabled){
    // Pre-release testing rules might deny the unauthenticated directory lookup.
    const user=users[0];
    await applyLoginPersistence(!!form.stayLoggedIn?.checked);
    setStayLoggedInPreference(!!form.stayLoggedIn?.checked);
    try{const cred=await signInWithEmailAndPassword(auth,user.fakeEmail,form.credential.value);
      const profile=await readUser(cred.user.uid);if(!profile||profile.active===false||!profile.pilotEnabled)throw Error("Account unavailable");
      state.session=profile;if(!profile.passwordSet){renderPilotPasswordSetup();return;}await refreshSessionData();renderHome();return;
    }catch(err){await signOut(auth).catch(()=>{});state.session=null;throw Error("Sign-in failed. Check your credentials.");}
  }
  await loginUser(users[0],form.credential.value,!!form.stayLoggedIn?.checked);
}
function renderPilotPasswordSetup(){
  state.currentView="pilotPassword";
  $app.innerHTML=`<main class="shell" style="max-width:460px;margin:8vh auto"><section class="card"><h2>Set your permanent password</h2><p class="helper">Your personal invitation code is temporary. Choose a password of at least 12 characters to activate your account.</p><form id="pilotPasswordForm" class="stack">${passwordFieldHtml("temporaryCode","Current invitation code or password",{autocomplete:"current-password"})}${passwordFieldHtml("password","New password",{minlength:12})}${passwordFieldHtml("confirmPassword","Confirm password",{minlength:12})}<div class="actions"><button>Activate account</button><button type="button" class="secondary" data-action="logout">Sign out</button></div></form></section></main>`;
}
async function finishPilotPassword(form){
  const user=auth.currentUser;
  if(!user||!state.session?.pilotEnabled||state.session.passwordSet)throw Error("Sign in with your invitation code first.");
  const password=form.password.value;
  if(password.length<12||password!==form.confirmPassword.value||password===form.temporaryCode.value)throw Error("Choose a different password, at least 12 characters, and enter it twice.");
  await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,form.temporaryCode.value));
  await updatePassword(user,password);
  await user.getIdToken(true);
  await updateDoc(doc(db,"users",user.uid),{passwordSet:true,passwordSetupRequired:false,updatedAt:serverTimestamp()});
  state.session=await readUser(user.uid);
  await refreshSessionData();renderHome();showToast("Your account is ready.");
}
function requirePilotAdmin(){
  if(!hasFullDevAccess(state.session)||!auth.currentUser)throw Error("System administrator access required.");
}
async function prepareLeaderPilot(form){
  requirePilotAdmin();
  const u=state.session,employeeId=cleanEmployeeId(u.employeeId);
  if(!employeeId||!u.passwordSet||!u.fakeEmail)throw Error("First assign your own employee ID and set a personal password.");
  if(form.password.value===DEFAULT_AUTH_PASSWORD)throw Error("Set a unique administrator password before preparing the pilot.");
  await signInWithEmailAndPassword(auth,u.fakeEmail,form.password.value);
  await assertEmployeeIdAvailable(employeeId,u.uid);
  const role=state.roles.find(r=>normalizeRoleKey(r.key)===normalizeRoleKey(u.role)||normalizeRoleKey(r.name)===normalizeRoleKey(u.role));
  const next={...u,pilotEnabled:true,roleId:role?.id||"",passwordSetupRequired:false};
  await runTransaction(db,async tx=>{
    const ref=doc(db,"pilotLogin",employeeId);const old=await tx.get(ref);
    if(old.exists()&&old.data().authEmail!==u.fakeEmail)throw Error("Employee ID already has an invitation.");
    tx.set(ref,{authEmail:u.fakeEmail});
    tx.update(doc(db,"users",u.uid),{pilotEnabled:true,roleId:next.roleId,passwordSetupRequired:false});
    tx.set(doc(db,"pilotMembers",u.uid),pilotMemberRecord(next));
    tx.set(doc(db,"pilotSettings","config"),{enabled:true});
  });
  state.session=next;leaderPilotEnabled=true;state.modal=null;
  await publishPilotBudgetViews();renderSystemAdmin();showToast("Pilot directory prepared. Verify your admin UID and test candidate rules before inviting leaders.");
}
async function invitePilotLeader(form){
  requirePilotAdmin();
  if(!state.session.pilotEnabled)throw Error("Prepare the pilot administrator account first.");
  const employeeId=cleanEmployeeId(form.employeeId.value);
  const firstName=form.firstName.value.trim(),lastName=form.lastName.value.trim(),role=state.roles.find(r=>r.id===form.roleId.value);
  const schoolIds=getFormSchoolIds(form),teamPosition=form.teamPosition.value;
  if(!firstName||!lastName||!employeeId||!role||!schoolIds.length||!teamPosition)throw Error("Complete all fields and assign at least one school.");
  if(isSystemAdmin({role:role.key,roles:[role.key,role.name]}))throw Error("Select a non-system-admin role.");
  await assertEmployeeIdAvailable(employeeId);
  await loadBudgetCodes();const finance=await getDoc(doc(db,"pilotSettings","finance"));if(!finance.exists())throw Error("Publish pilot budget views first.");
  const revision=finance.data().revision;
  const alias="pilot-"+crypto.randomUUID()+"@"+SYSTEM_EMAIL_DOMAIN;
  const code=pilotPassword(crypto);
  const secondary=getSecondaryAuth();
  const credential=await createUserWithEmailAndPassword(secondary,alias,code);
  const uid=credential.user.uid;
  const profile={firstName,lastName,usedName:`${firstName} ${lastName}`,displayName:`${firstName} ${lastName.slice(0,1)}.`,employeeId,fakeEmail:alias,accountType:"team",role:role.key,roles:[role.key],roleId:role.id,teamPosition,schoolIds,active:true,pilotEnabled:true,passwordRequired:true,passwordSet:false,passwordSetupRequired:true,pinResetRequired:false,onboardingRequired:false,notificationSettings:{inApp:true,push:false},createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  try{
    await runTransaction(db,async tx=>{
      const ref=doc(db,"pilotLogin",employeeId);const existing=await tx.get(ref);
      if(existing.exists())throw Error("Employee ID already has an invitation.");
      tx.set(ref,{authEmail:alias});tx.set(doc(db,"users",uid),profile);tx.set(doc(db,"pilotMembers",uid),pilotMemberRecord(profile));tx.set(doc(db,"pilotBudgetViews",uid),pilotBudgetView(profile,revision));
    });
  }catch(err){await deleteUser(credential.user).catch(()=>{});throw err;}
  finally{await signOut(secondary).catch(()=>{});}
  const link=new URL(location.href);link.search="";link.hash="";link.searchParams.set("employee",employeeId);
  state.modal={type:"pilotInviteResult",employeeId,code,link:link.href,name:profile.usedName};
  await loadAllUsers();renderSystemAdmin();
}

async function addUser(form) {
  const firstName = form.firstName.value.trim();
  const lastName = form.lastName.value.trim();
  const usedName = form.usedName?.value?.trim() || `${firstName} ${lastName}`;
  const selectedSchoolIds = getFormSchoolIds(form);
  const role = selectedNewUserRole(form);
  if(roleRequiresPassword(role))throw Error("Use System Admin → Leader pilot to create a secure leadership invitation.");
  if(leaderPilotEnabled)throw Error("New teacher enrollment is not enabled during the leader pilot.");
  const roles = [role];
  const teamPosition = "Unassigned";
  const pin = "0000";
  const employeeId = cleanEmployeeId(form.employeeId?.value);
  if (!employeeId) throw new Error("Enter an employee ID before creating a team member.");
  await assertEmployeeIdAvailable(employeeId);

  if (!firstName || !lastName) throw new Error("First and last name are required.");
  if (!selectedSchoolIds.length) throw new Error("Select at least one school.");
  await verifyCurrentLeaderPasswordIfNeeded(form);

  const fakeEmail = generateFakeEmail(firstName, lastName);
  const uid = await createFirebaseUserWithoutSwitchingSession(fakeEmail, DEFAULT_AUTH_PASSWORD);

  await setDoc(doc(db, "users", uid), {
    firstName,
    lastName,
    displayName: `${firstName} ${lastName.slice(0, 1)}.`,
    usedName,
    profileImageData: "",
    educationList: [],
    education: "",
    earlyEducationStart: "",
    whyEarlyEducation: "",
    birthday: "",
    leaderSummary: "",
    whatILike: {},
    fakeEmail,
    employeeId,
    accountType: "team",
    pin,
    teamPosition,
    role,
    pinResetRequired: true,
    onboardingRequired: true,
    roles,
    schoolIds: selectedSchoolIds,
    defaultCampusCareBuildingId: "",
    defaultCampusCareSublocation: "",
    active: true,
    passwordRequired: roleRequiresPassword(role),
    passwordSet: false,
    homeLayout: [],
    hiddenToolIds: [],
    notificationSettings: { inApp: true, push: false },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await createAudit("userCreated", { uid, fakeEmail, schoolIds: selectedSchoolIds, role, defaultPosition: teamPosition });
  await loadRoster();
  state.modal = null;
  showToast(roleRequiresPassword(role) ? "Leader added. They will finish setup during onboarding." : "Teacher added. They will finish setup during onboarding.");
}

async function resetUserPin(uid) {
  if((await readUser(uid))?.pilotEnabled)throw Error("This account uses a password. PIN reset is not available.");
  await updateDoc(doc(db, "users", uid), {
    pin: "0000",
    pinResetRequired: true,
    onboardingRequired: true,
    updatedAt: serverTimestamp()
  });
  await createAudit("pinReset", { uid });
  await loadRoster();
  showToast("PIN reset to 0000.");
}

async function resetUserForOnboarding(uid) {
  const target = await readUser(uid);
  if (!target) throw new Error("User not found.");
  const resetPatch = {
    onboardingRequired: true,
    onboardingPrototypeSteps: [],
    onboardingScheduleProgress: {},
    onboardingRunId: crypto.randomUUID(),
    onboardingActiveTask: null,
    onboardingWelcome: {},
    educationList: [],
    education: "",
    earlyEducationStart: "",
    whyEarlyEducation: "",
    whatILike: {},
    updatedAt: serverTimestamp()
  };
  await updateDoc(doc(db, "users", uid), resetPatch);
  await createAudit("userOnboardingReset", { uid, fakeEmail: target.fakeEmail || "" });
  await loadRoster();
  if (state.session?.uid === uid) {
    state.session = { ...state.session, ...resetPatch, updatedAt: new Date().toISOString() };
    state.onboardingStep = 0;
  }
  showToast("User reset. They can test onboarding again using their existing login.");
}

async function deleteAppUser(uid) {
  const target = await readUser(uid);
  if (!target) return;
  if(target.pilotEnabled){
    requirePilotAdmin();if(uid===state.session.uid)throw Error("You cannot deactivate the pilot administrator.");
    await runTransaction(db,async tx=>{tx.update(doc(db,"users",uid),{active:false,updatedAt:serverTimestamp()});tx.delete(doc(db,"pilotMembers",uid));tx.delete(doc(db,"pilotLogin",target.employeeId));tx.delete(doc(db,"pilotBudgetViews",uid));});
    await loadRoster();showToast("Pilot account deactivated. Existing records retained.");return;
  }
  await deleteDoc(doc(db, "users", uid));
  await createAudit("userDeletedFromFirestore", { uid });
  // Client-side Firebase Auth can only delete the currently signed-in user.
  // True admin deletion from Auth should be added later with a Cloud Function.
  await loadRoster();
  showToast("User deleted from Firestore. Auth deletion needs a later admin backend/Cloud Function.");
}

function renderNotificationsPanel() {
  const visibleNotifications=state.notifications.filter(rolloutNotificationVisible);
  return `<div class="notification-panel card">
    <div class="notification-heading"><strong>Notifications</strong><span>${getUnreadNotificationCount()} unread</span></div>
    ${notificationProblem?'<p class="helper">Notification updates are unavailable. <button type="button" class="secondary small" data-retry-inbox>Retry</button></p>':""}
    ${visibleNotifications.length ? visibleNotifications.map(n => `
      <button type="button" class="notification-row ${notificationRead(n) ? "" : "unread"}" data-open-notification="${n.id}">
        <b>${escapeHtml(n.title || "Notification")}</b>
        <span>${escapeHtml(n.body || "")}</span>
        <small>${n.createdAt?.toDate?.()?.toLocaleString?.()||"Recently"}</small>
      </button>
    `).join("") : `<div class="empty">No notifications yet.</div>`}
    ${visibleNotifications.length ? `<div class="notification-footer"><button type="button" class="clear-notifications-link" data-clear-notifications>Clear my notifications</button><button type="button" class="secondary small" data-action="notificationSettings">Preferences</button></div>` : ""}
  </div>`;
}

function getNotificationTargetTab(n) {
  if (n?.targetTab) return n.targetTab;
  const title = String(n?.title || "").toLowerCase();
  const body = String(n?.body || "").toLowerCase();
  if (title.includes("denied") || body.includes("denied") || body.includes("needs changes")) return "myRequests";
  if (title.includes("owner approval")) return "pendingOwner";
  if (title.includes("new money request") || title.includes("resubmitted")) return "pendingDoso";
  if (title.includes("approved") || title.includes("receipt")) return "receipts";
  return "submit";
}

function renderDevPreviewControls() {
  if (!isSystemAdmin(state.session)) return "";
  const roleOptions = state.roles.map(r => `<option value="${r.key || r.name}" ${state.devViewRoleKey === (r.key || r.name) ? "selected" : ""}>${r.name}</option>`).join("");
  const schoolOptions = state.schools.filter(s => s.active !== false).map(s => `<option value="${escapeHtml(s.id)}" ${state.devViewSchoolId === s.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("");
  const positionOptions = state.positions.map(p => `<option value="${p.name}" ${state.devViewPosition === p.name ? "selected" : ""}>${p.name}</option>`).join("");
  return `<div class="dev-preview-controls">
    <span>Preview as</span>
    <select data-dev-view-role><option value="">Actual role / full dev</option>${roleOptions}</select>
    <select data-dev-view-position><option value="">Actual position</option>${positionOptions}</select>
    <select data-dev-view-school aria-label="Preview location"><option value="">All locations / actual assignment</option>${schoolOptions}</select>
    ${devPreviewActive() ? `<button class="secondary small" type="button" data-clear-dev-preview>Clear preview</button>` : ""}
  </div>`;
}


function getOvaLogoHtml(className = "logo", fallbackText = "VV") {
  const logo = state.appSettings?.ovaLogoData || "";
  return logo ? `<img class="${className} image-logo" src="${logo}" alt="OVA logo" />` : `<div class="${className}">${fallbackText}</div>`;
}

function pageShell(content) {
  musicTool.leave();
  if(state.currentView!=="notes") notesTool.close();
  if(state.currentView!=="links") linksTool.close();
  if(state.currentView!=="huddle") huddle.stopWatch();
  const navigation = [
    ["home", "⌂", "Home", true],
    ["profile", "◉", "My profile", !restrictedPilot()],
    ["leadership", "▦", "Leadership", !restrictedPilot()&&canUseLeadership(state.session)],
    ["ownersPanel", "◇", "Owners", !restrictedPilot()&&canUseOwnersPanel(state.session)],
    ["systemAdmin", "⚙", "System admin", canUseSystemAdmin(state.session)]
  ];
  const pageTitles = { profile: "My profile", events: "Events", curriculum: "Curriculum", home: "Home", leadership: "Leadership", ownersPanel: "Owners", systemAdmin: "System admin" };
  const currentTitle = TOOL_BY_ID.has(state.currentView)?getToolDisplay(TOOL_BY_ID.get(state.currentView)).title:(pageTitles[state.currentView] || "Workspace");
  const pinnedTools = getAvailableTools(state.session).filter(t => t.id !== "weatherWatch" && isToolBookmarked(t.id));
  const pinnedHtml = pinnedTools.map(t => `<button type="button" class="vv-nav-link ${state.currentView === t.id ? 'is-current' : ''}" data-tool="${escapeHtml(t.id)}"><span class="vv-nav-icon">${toolImageSource(t.id) ? `<img src="${escapeHtml(toolImageSource(t.id))}" alt="" class="vv-nav-tool-logo" />` : t.icon}</span><span>${escapeHtml(getToolDisplay(t).title)}</span></button>`).join('');
  const navHtml = navigation.filter(item => item[3]).map(([action, icon, label]) =>
    `<button type="button" class="vv-nav-link ${state.currentView === action ? "is-current" : ""}" data-action="${action}" ${state.currentView === action ? 'aria-current="page"' : ""}><span class="vv-nav-icon" aria-hidden="true">${icon}</span><span>${label}</span></button>`
  ).join("");
  return `
    <div class="vv-app-layout">
      <aside class="vv-sidebar" aria-label="Primary navigation">
        <div class="vv-brand">${getOvaLogoHtml("logo", "VV")}<span><strong>Village Vibes</strong><small>Team workspace</small></span></div>
        <div class="vv-sidebar-label">WORKSPACE</div>
        <nav class="vv-side-links">${navHtml}</nav>${pinnedHtml ? `<div class="vv-sidebar-label">PINNED TOOLS</div><nav class="vv-side-links">${pinnedHtml}</nav>` : ""}
        <div class="vv-sidebar-bottom">
          <button class="vv-nav-link" type="button" data-action="notificationSettings"><span class="vv-nav-icon">⚙</span><span>Notification settings</span></button>
          <button class="vv-nav-link" type="button" data-toggle-theme><span class="vv-nav-icon">◐</span><span>${getThemePreference() === "dark" ? "Light appearance" : "Dark appearance"}</span></button>
          <button class="vv-nav-link vv-logout-link" type="button" data-action="logout"><span class="vv-nav-icon">↪</span><span>Sign out</span></button>
        </div>
      </aside>
      <div class="vv-main-column">
        <header class="topbar vv-clean-topbar">
          <div class="topbar-inner">
            <div class="vv-page-heading"><span class="vv-mobile-brand">Village Vibes <span>·</span> </span><strong>${escapeHtml(currentTitle)}</strong>${state.session?.accountType!=="family"&&!restrictedPilot()?renderWeatherHeader():""}</div>
            <div class="vv-top-actions">
              ${TOOL_BY_ID.has(state.currentView)?favoriteModeButton():""}
              <button class="notification-button vv-icon-button" type="button" data-toggle-notifications aria-label="Notifications" title="Notifications">🔔${getUnreadNotificationCount() ? `<span>${getUnreadNotificationCount()}</span>` : ""}</button>
              <button class="user-pill clickable-user-pill vv-account-button" type="button" ${restrictedPilot()?"disabled":"data-open-self-profile"} title="My profile">${uAvatarForShell(state.session)}<span class="vv-account-name">${escapeHtml(makeDisplayName(state.session))}</span></button>
            </div>
          </div>
          ${state.notificationsOpen ? renderNotificationsPanel() : ""}
        </header>
        <details class="vv-mobile-navigation"><summary>☰ &nbsp; Menu</summary><nav>${navHtml}${pinnedHtml}<button type="button" class="vv-nav-link" data-action="notificationSettings">Notification settings</button><button type="button" class="vv-nav-link" data-toggle-theme>Toggle appearance</button><button type="button" class="vv-nav-link" data-action="logout">Sign out</button></nav></details>
        ${isSystemAdmin(state.session) ? `<div class="vv-dev-tools">${renderDevPreviewControls()}</div>` : ""}
        <main class="shell vv-content">${content}</main>
      </div>
    </div>
  `;
}

function uAvatarForShell(user) {
  const name = makeDisplayName(user || {});
  const initials = name.split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase() || "VV";
  return user?.profileImageData ? `<img class="vv-account-avatar" src="${user.profileImageData}" alt="" />` : `<span class="vv-account-avatar vv-initials">${escapeHtml(initials)}</span>`;
}

function renderPortalChoice() {
  state.currentView = "landing";
  $app.innerHTML = `
    <main class="portal-entry portal-entry-v215">
      <div class="portal-glow portal-glow-one" aria-hidden="true"></div>
      <div class="portal-glow portal-glow-two" aria-hidden="true"></div>
      <header class="portal-entry-header">
        <div class="portal-brand">${getOvaLogoHtml("portal-brand-mark", "OVA")}<span class="portal-brand-wordmark">Village Vibes<small>OAK VILLAGE ACADEMY</small></span></div>
        <button class="theme-toggle-button secondary small" type="button" data-toggle-theme>${getThemePreference() === "dark" ? "☀️ Light" : "🌙 Dark"}</button>
      </header>
      <div class="portal-entry-intro">
        <div class="portal-eyebrow"><span class="portal-eyebrow-dot"></span> YOUR COMMUNITY, CONNECTED</div>
        <h1>One village.<br><em>Two ways to connect.</em></h1>
        <p>Whether you're part of our team or part of our families, there's a place for you here.</p>
      </div>
      <div class="portal-entry-grid">
        <button type="button" class="portal-entry-card portal-family-card" data-portal-choice="family">
          <span class="portal-card-art portal-art-family" aria-hidden="true">
            <svg viewBox="0 0 360 145" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="293" cy="25" r="56" fill="currentColor" opacity=".09"/><circle cx="72" cy="127" r="65" fill="currentColor" opacity=".07"/><path d="M113 92 180 38l67 54v47H113V92Z" fill="currentColor" opacity=".17"/><path d="M100 94 180 28l80 66" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M131 88v51h98V88" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M168 139v-36h26v36" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M149 98h9m44 0h9" stroke="currentColor" stroke-width="8" stroke-linecap="round"/><path d="M42 133c12-23 24-30 38-30s27 9 39 30M257 133c12-23 24-30 38-30s27 9 39 30" stroke="currentColor" opacity=".5" stroke-width="5" stroke-linecap="round"/></svg>
          </span>
          <span class="portal-card-kicker">FOR OUR FAMILIES</span>
          <span class="portal-entry-name">Family Portal</span>
          <span class="portal-entry-desc">A welcoming space for the people who make our village feel like home.</span>
          <span class="portal-entry-cta">Enter Family Portal <span class="portal-arrow" aria-hidden="true">→</span></span>
        </button>
        <button type="button" class="portal-entry-card portal-team-card" data-portal-choice="team">
          <span class="portal-card-art portal-art-team" aria-hidden="true">
            <svg viewBox="0 0 360 145" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="292" cy="19" r="59" fill="currentColor" opacity=".08"/><circle cx="63" cy="137" r="65" fill="currentColor" opacity=".08"/><circle cx="180" cy="47" r="20" stroke="currentColor" stroke-width="7"/><circle cx="114" cy="69" r="15" stroke="currentColor" stroke-width="6"/><circle cx="246" cy="69" r="15" stroke="currentColor" stroke-width="6"/><path d="M135 132v-19c0-25 20-43 45-43s45 18 45 43v19H135ZM70 132v-14c0-19 16-34 35-34h14m122 0h14c19 0 35 15 35 34v14" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="m173 108 8 8 16-20" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
          <span class="portal-card-kicker">FOR OUR TEAM</span>
          <span class="portal-entry-name">Team Portal</span>
          <span class="portal-entry-desc">Everything our educators and leaders need to stay connected and supported.</span>
          <span class="portal-entry-cta">Enter Team Portal <span class="portal-arrow" aria-hidden="true">→</span></span>
        </button>
      </div>
      <footer class="portal-entry-footer"><span>Growing together, every day.</span><span>Oak Village Academy <span aria-hidden="true">·</span> Village Vibes</span></footer>
    </main>
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `;
}

function renderFamilyLogin() {
  state.currentView = "landing";
  $app.innerHTML = `
    <main class="portal-login-shell portal-login-v217">
      <div class="portal-login-top"><button type="button" class="secondary small" data-portal-back>← Back to portals</button><span class="portal-brand">${getOvaLogoHtml("portal-brand-mark", "OVA")} Village Vibes</span></div>
      <section class="card portal-login-card">
        <div class="portal-login-eyebrow">WELCOME TO OUR VILLAGE</div>
        <div class="portal-login-icon" aria-hidden="true">⌂</div>
        <h1>Welcome, families.</h1>
        <p class="helper">Your connection to the Oak Village Academy community.</p>
        <div class="portal-login-divider"><span>FAMILY PORTAL</span></div>
        <form id="familyPortalLoginForm" class="stack" autocomplete="on">
          <label>Email address<input name="email" type="email" autocomplete="username" required placeholder="you@example.com" /></label>
          <label>Password<input name="password" type="password" autocomplete="current-password" required placeholder="Enter your password" /></label>
          <button type="submit">Log In to Family Portal</button>
        </form>
        <p class="portal-family-note">Family accounts are not enabled yet. This login is a preview and does not grant access to team information.</p>
      </section>
    </main>
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `;
}

function renderLanding() {
  if(leaderPilotEnabled)state.portalChoice="team";
  if (state.portalChoice === "choose") { renderPortalChoice(); return; }
  if (state.portalChoice === "family") { renderFamilyLogin(); return; }
  state.currentView = "landing";
  $app.innerHTML = `
    <main class="shell team-login-v217 team-id-login-v223">
      <section class="hero card login-hero">
        ${leaderPilotEnabled?"":'<button type="button" class="secondary small portal-team-back" data-portal-back>← Back to portals</button>'}
        <div class="logo-row">${getOvaLogoHtml("logo", "OVA")}
          <button class="theme-toggle-button secondary small" type="button" data-toggle-theme>${getThemePreference() === "dark" ? "☀️ Light" : "🌙 Dark"}</button>
        </div>
        <div class="team-id-intro"><div class="portal-login-eyebrow">OAK VILLAGE ACADEMY · TEAM PORTAL</div>
          <h1>Welcome back, team.</h1><p class="helper">${leaderPilotEnabled?"Sign in using your employee ID and password or your personal invitation code.":"Sign in using your employee ID and your PIN or password."}</p></div>
        <form id="employeeIdLoginForm" class="team-id-form" autocomplete="on">
          <label>Employee ID<input name="employeeId" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="24" autocomplete="username" placeholder="Enter your clock-in ID" value="${escapeHtml((new URLSearchParams(location.search).get("employee")||"").match(/^\d{1,24}$/)?.[0]||"")}" required autofocus></label>
          <label>PIN or password<input name="credential" type="password" autocomplete="current-password" placeholder="Enter your PIN or password" required></label>
          <label class="stay-login-toggle"><input type="checkbox" name="stayLoggedIn" ${getStayLoggedInPreference()?'checked':''} /><span class="stay-switch" aria-hidden="true"></span><span class="stay-text">Stay logged in on this device</span></label>
          <button type="submit">Log In to Team Portal</button>
        </form>
        <p class="helper team-id-help">Don't have an employee ID assigned yet? Ask your leader to add it under <strong>Leadership → Users → Team Members</strong>.</p>
        ${leaderPilotEnabled?"":'<button type="button" class="secondary small" data-show-legacy-roster>Use previous name-based login (migration only)</button>'}
        ${state.showLegacyRoster?`<div class="card roster-card"><label>School<select id="schoolSelect">${state.schools.map(sc=>`<option value="${sc.id}" ${sc.id===state.selectedSchoolId?'selected':''}>${escapeHtml(sc.name)}</option>`).join('')}</select></label>${renderRosterSection('Team Members',state.roster,'No team members at this school.')}</div>`:''}
      </section>
    </main>
    ${state.modal ? renderModal() : ""}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `;
}

let shortcutUi={menu:null,rename:null,draft:"",moving:null,drag:null,drop:null};
function shortcutChip(item){
 const rename=shortcutUi.rename===item.id;
 const changed=rename&&shortcutUi.draft.trim()!==item.label;
 return `<span class="vv-shortcut ${shortcutUi.drag===item.id?'vv-dragging':''}" draggable="${rename?'false':'true'}" data-shortcut-drag="${escapeHtml(item.id)}">${rename?`<input class="vv-shortcut-rename" data-shortcut-rename-input="${escapeHtml(item.id)}" value="${escapeHtml(shortcutUi.draft)}" maxlength="80" aria-label="Rename shortcut"><button type="button" class="vv-shortcut-rename-action ${changed?'changed':''}" data-shortcut-rename-action="${escapeHtml(item.id)}" title="${changed?'Save name':'Cancel rename'}">${changed?'✓':'×'}</button>`:`<button type="button" class="bookmark-chip" data-open-shortcut="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button><button type="button" class="secondary small vv-shortcut-dots" data-edit-shortcut="${escapeHtml(item.id)}" aria-label="Options for ${escapeHtml(item.label)}" aria-expanded="${shortcutUi.menu===item.id}">⋯</button>`}${shortcutUi.menu===item.id&&!rename?`<div class="vv-shortcut-menu"><button type="button" data-shortcut-action="rename" data-shortcut-id="${escapeHtml(item.id)}">Rename</button><button type="button" data-shortcut-action="move" data-shortcut-id="${escapeHtml(item.id)}">Move</button><button type="button" data-shortcut-action="remove" data-shortcut-id="${escapeHtml(item.id)}">Remove</button></div>`:''}${shortcutUi.moving===item.id?`<div class="vv-shortcut-move"><strong>Move to</strong><button type="button" data-shortcut-move-to="" data-shortcut-id="${escapeHtml(item.id)}">Home (outside folders)</button>${(getToolPrefs().shortcutFolders||[]).map(f=>`<button type="button" data-shortcut-move-to="${escapeHtml(f.id)}" data-shortcut-id="${escapeHtml(item.id)}">📁 ${escapeHtml(f.name)}</button>`).join('')}<button type="button" data-shortcut-move-cancel>Cancel</button></div>`:''}</span>`;
}
function renderShortcutBar(allTools) {
 const prefs=getToolPrefs();const shortcuts=(prefs.shortcuts||[]).filter(x=>x.tabId&&allTools.some(t=>t.id===x.toolId));
 const folders=prefs.shortcutFolders||[];
 const zone=(id,contents,extra='')=>`<div class="vv-shortcut-dropzone ${shortcutUi.drop===id?'vv-drop-target':''} ${extra}" data-shortcut-dropzone="${escapeHtml(id)}">${contents}</div>`;
 return `<div class="card slim-card vv-shortcut-bar"><div class="vv-shortcut-heading"><strong>Shortcuts</strong><button class="secondary small" type="button" data-create-shortcut-folder>+ Folder</button></div><div class="bookmark-tools">${zone('',shortcuts.filter(x=>!x.folderId).map(shortcutChip).join('')||'<span class="helper vv-shortcut-empty">Drag shortcuts here</span>','vv-shortcut-root')}${folders.map(f=>`<div class="vv-shortcut-folder-wrap" draggable="true" data-shortcut-folder-drag="${escapeHtml(f.id)}"><details class="vv-shortcut-folder"><summary>📁 ${escapeHtml(f.name)}</summary>${zone(f.id,shortcuts.filter(x=>x.folderId===f.id).map(shortcutChip).join('')||'<span class="helper">Drop shortcuts here</span>','vv-shortcut-dropdown')}</details></div>`).join('')}</div></div>`;
}
document.addEventListener('pointerdown',event=>{
  if(event.target.closest('.vv-shortcut-folder'))return;
  document.querySelectorAll('.vv-shortcut-folder[open]').forEach(folder=>folder.open=false);
});
function updateShortcutBar(){const host=document.querySelector('.vv-shortcut-bar');if(host){
  const open=new Set([...host.querySelectorAll(".vv-shortcut-folder[open]")].map(el=>el.parentElement.dataset.shortcutFolderDrag));
  const wrapper=document.createElement('div');wrapper.innerHTML=renderShortcutBar(getAvailableTools(state.session));host.replaceWith(wrapper.firstElementChild);
  document.querySelectorAll(".vv-shortcut-folder").forEach(el=>{if(open.has(el.parentElement.dataset.shortcutFolderDrag))el.open=true;});scheduleShortcutPosition();
}}
function placeShortcutPopup(anchor,panel){
  if(!anchor||!panel)return;
  const gap=6,margin=8,vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;
  panel.style.setProperty("--vv-popup-max-h",Math.max(40,vh-2*margin)+"px");
  panel.style.setProperty("--vv-popup-x",margin+"px");panel.style.setProperty("--vv-popup-y",margin+"px");
  const r=anchor.getBoundingClientRect(),w=Math.min(panel.getBoundingClientRect().width,vw-2*margin);
  const natural=Math.min(panel.scrollHeight+2,vh-2*margin),below=vh-margin-r.bottom-gap,above=r.top-margin-gap;
  const upward=below<natural&&above>below,available=Math.max(40,upward?above:below),height=Math.min(natural,available);
  const desiredX=r.left+w>vw-margin?r.right-w:r.left;
  const x=Math.max(margin,Math.min(desiredX,vw-margin-w));
  const y=Math.max(margin,Math.min(upward?r.top-gap-height:r.bottom+gap,vh-margin-height));
  panel.style.setProperty("--vv-popup-x",x+"px");panel.style.setProperty("--vv-popup-y",y+"px");panel.style.setProperty("--vv-popup-max-h",height+"px");
}
let shortcutPositionFrame=0;
function scheduleShortcutPosition(){if(shortcutPositionFrame)return;shortcutPositionFrame=requestAnimationFrame(()=>{shortcutPositionFrame=0;
  document.querySelectorAll(".vv-shortcut-folder[open]").forEach(folder=>placeShortcutPopup(folder.querySelector("summary"),folder.querySelector(".vv-shortcut-dropdown")));
  document.querySelectorAll(".vv-shortcut-menu,.vv-shortcut-move").forEach(panel=>placeShortcutPopup(panel.parentElement.querySelector("[data-edit-shortcut]")||panel.parentElement,panel));
});}
document.addEventListener("toggle",e=>{if(e.target.matches?.(".vv-shortcut-folder"))scheduleShortcutPosition();},true);
window.addEventListener("resize",scheduleShortcutPosition);
window.addEventListener("scroll",()=>{if(document.querySelector(".vv-shortcut-folder[open],.vv-shortcut-menu,.vv-shortcut-move"))scheduleShortcutPosition();},true);

function moveShortcut(id,folderId,beforeId=null){const prefs=getToolPrefs();const arr=prefs.shortcuts||[];const from=arr.findIndex(x=>x.id===id);if(from<0)return;const [item]=arr.splice(from,1);item.folderId=folderId;const to=beforeId?arr.findIndex(x=>x.id===beforeId):-1;arr.splice(to<0?arr.length:to,0,item);prefs.shortcuts=arr;saveToolPrefs(prefs);}
function renameShortcut(id,name){const prefs=getToolPrefs();const item=(prefs.shortcuts||[]).find(x=>x.id===id);if(!item||!name.trim())return;item.label=name.trim().slice(0,80);saveToolPrefs(prefs);}
function isTabShortcutSaved(toolId, tabId) {
  return (getToolPrefs().shortcuts||[]).some(s=>s.toolId===toolId && s.tabId===tabId);
}
function addTabShortcut(toolId, tabId, label) {
  if(!toolId || !tabId)return;
  const prefs=getToolPrefs();prefs.shortcuts=prefs.shortcuts||[];
  const exists=prefs.shortcuts.find(s=>s.toolId===toolId&&s.tabId===tabId);
  if(exists){prefs.shortcuts=prefs.shortcuts.filter(s=>s!==exists);saveToolPrefs(prefs);favoriteFeedback("Shortcut removed.");return;}
  prefs.shortcuts.push({id:crypto.randomUUID(),toolId,tabId,label:label.trim(),folderId:""});
  saveToolPrefs(prefs);favoriteFeedback("Tab shortcut added to Home.");
}
function shortcutTabMarkup(toolId,tabId,label) {
  if(!favoriteMode)return `<button type="button" data-campus-tab="${escapeHtml(tabId)}">${escapeHtml(label)}</button>`;
  const saved=isTabShortcutSaved(toolId,tabId);
  return `<span class="vv-shortcut-tab"><button type="button" class="vv-shortcut-tab-link" data-campus-tab="${escapeHtml(tabId)}">${escapeHtml(label)}</button><button type="button" class="vv-shortcut-tab-star ${saved?'is-saved':''}" title="${saved?'Remove shortcut':'Shortcut this tab'}" aria-label="${saved?'Remove shortcut for':'Add shortcut for'} ${escapeHtml(label)}" aria-pressed="${saved}" data-tab-shortcut="${escapeHtml(toolId)}" data-tab-shortcut-id="${escapeHtml(tabId)}" data-tab-shortcut-label="${escapeHtml(label)}">${saved?'★':'☆'}</button></span>`;
}
function renderHome() {
  if(state.session?.pilotEnabled&&!state.session.passwordSet){renderPilotPasswordSetup();return;}
  if (state.session && isOnboardingRequired(state.session)) { renderOnboardingPage(); return; }
  state.currentView = "home";
  if (state.modal && ["login", "adminPasswordLogin"].includes(state.modal.type)) state.modal = null;

  const admin=hasFullDevAccess(state.session);
  const allTools=orderToolsForHome(getAvailableTools(state.session).filter(t=>admin||t.id!=="weatherWatch").map(getToolDisplay));
  const prefs=getToolPrefs();
  const visibleTools=admin?allTools:allTools.filter(t=>!(prefs.hidden||[]).includes(t.id));
  const hiddenCount=homeHiddenTools().length;

  $app.innerHTML = pageShell(`
    <section class="grid">
      <div class="card home-welcome-card">
        <div class="vv-welcome-kicker">YOUR VILLAGE · YOUR WORKSPACE</div><h2>Welcome, ${escapeHtml(state.session.firstName || "friend")} <span aria-hidden="true">✦</span></h2>
        <p class="helper">Everything you need to keep your village thriving, all in one place. Pin your favorites, rearrange your tools, and make this space your own.</p>
      </div>

      ${renderShortcutBar(allTools)}

      <div class="tool-home-actions ${admin?'vv-admin-tool-actions':''}">
        ${!admin&&!appToolsKnown?`<div class="vv-rollout-legend"><small>${appToolsError?'Tool availability could not be verified.':'Checking tool availability…'} ${appToolsError?'<button type="button" class="secondary small" data-retry-tool-config>Retry</button>':''}</small></div>`:""}
        ${admin?`<div class="vv-rollout-legend"><strong>Tool visibility</strong><span>${allTools.filter(t=>isToolActive(t.id)).length} active · ${allTools.filter(t=>!isToolActive(t.id)).length} hidden</span><small>Active tools follow role access settings.</small>${appToolsError?`<small class="vv-rollout-error">Visibility could not be verified. <button type="button" class="secondary small" data-retry-tool-config>Retry</button></small>`:""}${toolSeedError?`<small class="vv-rollout-error">${escapeHtml(toolSeedError)} <button type="button" data-seed-tool-settings class="secondary small">Retry setup</button></small>`:""}</div>`:""}
        <button type="button" class="secondary vv-hidden-tools-button" data-open-hidden-tools>Hidden tools <span>${hiddenCount}</span></button>
      </div>

      <div class="tool-grid square-grid" data-tool-drop-zone>
        ${visibleTools.length ? visibleTools.map(t => renderToolTile(t)).join("") : `<div class="empty grid-empty">${!admin&&!appToolsKnown?"Tools will appear once their availability has been verified.":"No tools are enabled for your role yet. Ask a system admin to enable a tool permission for your role."}</div>`}
      </div>
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}

function homeHiddenTools(){
  const admin=hasFullDevAccess(state.session),prefs=getToolPrefs();
  return orderToolsForHome(getAvailableTools(state.session).filter(t=>admin?!isToolActive(t.id):(prefs.hidden||[]).includes(t.id)&&t.id!=="weatherWatch").map(getToolDisplay));
}
let hiddenToolsDialog=null;
function filterHiddenToolsDialog(){
  if(!hiddenToolsDialog)return;
  const term=hiddenToolsDialog.querySelector("[data-hidden-tools-search]").value.trim().toLowerCase();
  let visible=0;
  hiddenToolsDialog.querySelectorAll("[data-hidden-tool-row]").forEach(row=>{row.hidden=!row.dataset.search.includes(term);if(!row.hidden)visible++;});
  hiddenToolsDialog.querySelector("[data-hidden-tools-empty]").hidden=visible>0;
}
function refreshHiddenToolsDialog(){
  if(!hiddenToolsDialog?.open)return;
  const admin=hasFullDevAccess(state.session);
  const list=hiddenToolsDialog.querySelector("[data-hidden-tools-list]");
  list.innerHTML=homeHiddenTools().map(t=>`<div class="vv-hidden-tool-row" data-hidden-tool-row data-search="${escapeHtml((t.title+" "+t.desc).toLowerCase())}">${t.imageData?`<img src="${escapeHtml(t.imageData)}" alt="" loading="lazy">`:`<span class="vv-hidden-row-icon">${t.icon}</span>`}<div><strong>${escapeHtml(t.title)}</strong><p class="helper">${escapeHtml(t.desc||"")}</p></div><button type="button" class="secondary small" data-dialog-tool="${escapeHtml(t.id)}" ${admin&&!appToolsReady?"disabled":""}>${admin?"Activate":"Restore"}</button></div>`).join("");
  filterHiddenToolsDialog();
}
function closeHiddenToolsDialog(){hiddenToolsDialog?.close();}
function openHiddenToolsDialog(){
  if(hiddenToolsDialog?.open)return;
  const dialog=document.createElement("dialog");dialog.className="vv-hidden-tools-dialog";dialog.setAttribute("aria-labelledby","vv-hidden-tools-title");
  dialog.innerHTML=`<div class="vv-hidden-tools-head"><div><h2 id="vv-hidden-tools-title">Hidden tools</h2><p class="helper">${hasFullDevAccess(state.session)?"Tools currently hidden from other users.":"Tools you have hidden from your home screen."}</p></div><button type="button" class="secondary small" data-close-hidden-tools aria-label="Close">✕</button></div><input type="search" data-hidden-tools-search placeholder="Search hidden tools…" aria-label="Search hidden tools"><div class="vv-hidden-tools-list" data-hidden-tools-list></div><div class="empty" data-hidden-tools-empty>No matching hidden tools.</div><small data-hidden-tools-status role="status"></small>`;
  document.body.append(dialog);hiddenToolsDialog=dialog;dialog.showModal();refreshHiddenToolsDialog();dialog.querySelector("[data-hidden-tools-search]").focus();
  dialog.addEventListener("input",e=>{if(e.target.matches("[data-hidden-tools-search]"))filterHiddenToolsDialog();});
  dialog.addEventListener("close",()=>{if(hiddenToolsDialog===dialog)hiddenToolsDialog=null;dialog.remove();document.querySelector("[data-open-hidden-tools]")?.focus();});
  dialog.addEventListener("click",async e=>{
    if(e.target===dialog||e.target.closest("[data-close-hidden-tools]")){dialog.close();return;}
    const btn=e.target.closest("[data-dialog-tool]");if(!btn)return;const key=btn.dataset.dialogTool;
    btn.disabled=true;
    try{if(hasFullDevAccess(state.session)){if(!isToolActive(key))await toggleToolRollout(key);}else if(canOpenTool(state.session,key)){const prefs=getToolPrefs();prefs.hidden=(prefs.hidden||[]).filter(id=>id!==key);saveToolPrefs(prefs);renderHome();}refreshHiddenToolsDialog();}
    catch(err){dialog.querySelector("[data-hidden-tools-status]").textContent=err.message||"Update failed.";btn.disabled=false;}
  });
}
function todayIso() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function moneyFieldInputType(type) {
  if (type === "money" || type === "number") return "number";
  if (type === "date") return "date";
  return "text";
}


function getUserSchoolIds(user = state.session) {
  if (user?.uid === state.session?.uid && devPreviewActive() && state.devViewSchoolId) return [state.devViewSchoolId];
  return [...new Set([...(Array.isArray(user?.schoolIds) ? user.schoolIds : []), user?.schoolId].filter(Boolean))];
}

// School is the top-level context for new campus records. Never infer multiple schools for one record.
function allowedSchoolIds(user = state.session) {
  const assigned = getUserSchoolIds(user);
  return (state.schools || []).filter(s => s.active !== false && (assigned.includes(s.id) || (isSystemAdmin(user) && !(user?.uid === state.session?.uid && devPreviewActive() && state.devViewSchoolId)))).map(s => s.id);
}
function activeSchoolContext() {
  const ids = allowedSchoolIds();
  if (!ids.length) return "";
  return ids.includes(state.selectedSchoolId) ? state.selectedSchoolId : ids[0];
}
function schoolContextField(name = "schoolId", selected = "") {
  const ids = allowedSchoolIds();
  const current = ids.includes(selected) ? selected : activeSchoolContext();
  if (!ids.length) return `<p class="helper">No school assigned. Ask an administrator to assign a location.</p>`;
  if (ids.length === 1) return `<input type="hidden" name="${name}" value="${escapeHtml(ids[0])}"><p class="helper">School: <strong>${escapeHtml(getSchoolNameById(ids[0]))}</strong></p>`;
  return `<label>School / Location<select name="${name}" required>${ids.map(id=>`<option value="${escapeHtml(id)}" ${id===current?'selected':''}>${escapeHtml(getSchoolNameById(id))}</option>`).join('')}</select></label>`;
}
function requiredSchoolFromForm(form) {
  const id = String(form.elements.namedItem('schoolId')?.value || activeSchoolContext());
  if (!id || !allowedSchoolIds().includes(id)) throw new Error('Select a school assigned to your account.');
  return id;
}
// Centralized school guard: reject records with missing/foreign school scope rather than treating them as global.
function recordSchoolIds(record) {
  if (!record) return [];
  const ids = Array.isArray(record.schoolIds) ? record.schoolIds : [];
  return [...new Set([...ids, record.schoolId].filter(Boolean))];
}
function requireRecordSchoolAccess(record, { allowLegacy = false } = {}) {
  const ids = recordSchoolIds(record);
  if (!ids.length) {
    if (allowLegacy && isSystemAdmin(state.session)) return;
    throw new Error('This older record has no school assigned. Ask a system administrator to assign it before editing.');
  }
  if (!ids.some(id => allowedSchoolIds().includes(id))) throw new Error('This record belongs to a school outside your access.');
}
function requireRecordActiveSchool(record) {
  requireRecordSchoolAccess(record);
  if (!recordSchoolIds(record).includes(activeSchoolContext())) throw new Error('Switch to the record’s school before editing it.');
}
function recordMatchesActiveSchool(record) {
  const id = activeSchoolContext();
  if (!id) return false;
  return recordSchoolIds(record).includes(id);
}
function getSchoolNameById(id) {
  return state.schools.find(s => s.id === id)?.name || "Unknown School";
}

function getDefaultRequestSchoolId() {
  const ids=allowedSchoolIds();
  return ids.includes(state.selectedSchoolId)?state.selectedSchoolId:ids[0]||"";
}

// Per-budget visibility: old records default to all leaders and owners.
// A role can allow every position or only a named subset.
function budgetAccessForRole(code, roleKey) {
  const access = code?.access;
  if (!access || !Object.prototype.hasOwnProperty.call(access, roleKey)) return ['leader','owner'].includes(roleKey) ? ['__any__'] : [];
  return Array.isArray(access[roleKey]) ? access[roleKey] : [];
}
function canUseBudgetCode(code, user = state.session) {
  if (!user) return false;
  if (isSystemAdmin(user) && !devPreviewActive()) return true;
  const viewed = getPermissionUser(user);
  const roleKeys = getUserRoleKeys(viewed).map(normalizeRoleKey);
  const position = String(viewed?.teamPosition || viewed?.position || '').toLowerCase();
  return state.roles.some(role => {
    const key = normalizeRoleKey(role.key || role.name);
    if (!roleKeys.includes(key)) return false;
    const positions = budgetAccessForRole(code, key);
    return positions.includes('__any__') || positions.some(p => String(p).toLowerCase() === position);
  }) || roleKeys.some(key => {
    const positions = budgetAccessForRole(code,key);
    return positions.includes('__any__') || positions.some(p=>String(p).toLowerCase()===position);
  });
}
function readBudgetAccess(form) {
  const access = {};
  state.roles.forEach(role => {
    const key = normalizeRoleKey(role.key || role.name);
    const enabled = form.querySelector(`[data-budget-role="${key}"]`)?.checked;
    if (!enabled) { access[key] = []; return; }
    const positions = Array.from(form.querySelectorAll(`[data-budget-position="${key}"]:checked`)).map(el=>el.value);
    access[key] = positions.length ? positions : ['__any__'];
  });
  return access;
}
function renderBudgetAccessEditor(code) {
  return `<div class="card subtle-card vv-budget-access"><h3>Who can use this budget?</h3><p class="helper">By default, all Leaders and Owners can select this budget in Money Requests. Uncheck a role to hide it, or select positions to limit access within a role.</p>
  ${state.roles.map(role=>{
    const key=normalizeRoleKey(role.key || role.name);
    const positions=budgetAccessForRole(code,key);
    const enabled=positions.length>0;
    return `<div class="vv-budget-access-role"><label class="check-row"><input type="checkbox" data-budget-role="${escapeHtml(key)}" ${enabled?'checked':''}/> <strong>${escapeHtml(role.name || role.key)}</strong></label>
      <div class="vv-budget-position-options"><span class="helper">Positions (leave all unchecked for any position):</span>${state.positions.map(pos=>`<label class="check-row"><input type="checkbox" data-budget-position="${escapeHtml(key)}" value="${escapeHtml(pos.name)}" ${enabled&&!positions.includes('__any__')&&positions.includes(pos.name)?'checked':''}/> ${escapeHtml(pos.name)}</label>`).join('')}</div></div>`;
  }).join('')}</div>`;
}
function budgetCodeAppliesToSchool(code, schoolId) {
  if (!schoolId) return true;
  if (code.allSchools !== false) return true;
  const ids = Array.isArray(code.schoolIds) ? code.schoolIds : [];
  return ids.includes(schoolId);
}

function getFilteredBudgetCodesForCurrentRequest() {
  const selected = document.querySelector('[name="requestSchoolId"]')?.value || (state.moneyRequestsTab==="receipts"?state.moneyRequests.find(r=>r.id===state.activeReceiptRequestId)?.requestSchoolId:"") || getDefaultRequestSchoolId();
  return state.budgetCodes.filter(c => budgetCodeAppliesToSchool(c, selected) && canUseBudgetCode(c));
}

function renderSchoolOptionsForUser(user = state.session, selected = "") {
  const ids=allowedSchoolIds(user);
  const options=state.schools.filter(s=>ids.includes(s.id));
  const pick = selected || getDefaultRequestSchoolId();
  return options.map(s => `<option value="${escapeHtml(s.id)}" ${s.id === pick ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("");
}

function getRequestSchoolName(request) {
  return request.requestSchoolName || getSchoolNameById(request.requestSchoolId) || "No location";
}

function userCanSeeMoneyRequestForStage(request, stage, user = state.session) {
  if (hasFullDevAccess(user)) return true;
  const schoolId = request.requestSchoolId;
  if (!schoolId) return false;
  // Location-scoped stages: DOSO approval and DOSO receipt follow-up should only
  // show requests for schools assigned to that user.
  if (stage === "pendingDoso" || stage === "receipts") {
    return userSchoolMatchesScope([schoolId], user);
  }
  // Owner queues are also location-aware. Owners with multiple schools will see
  // each assigned location grouped separately; owners with one school only see that school.
  if (stage === "pendingOwner" || stage === "finalApproved") {
    return userSchoolMatchesScope([schoolId], user);
  }
  return true;
}

function renderBudgetCategoryOptions(selected = "") {
  const codes = getFilteredBudgetCodesForCurrentRequest();
  return `<option value="">Choose category</option>${codes.map(c => `
    <option value="${escapeHtml(c.category || "")}" data-code="${escapeHtml(c.code || "")}" ${String(selected) === String(c.category || "") ? "selected" : ""}>${escapeHtml(c.category || "Untitled")}</option>
  `).join("")}`;
}

function renderMoneyRequestCustomField(field, typeId, lineKey, fieldIndex) {
  const required = field.required ? "required" : "";
  const name = `custom__${typeId}__${lineKey}__${fieldIndex}`;
  const label = field.label || "Custom Field";
  if (field.type === "textarea" || field.type === "longText") {
    return `<label class="money-custom-field money-custom-wide">${label}${field.required ? " *" : ""}<textarea name="${name}" data-custom-field="${fieldIndex}" ${required}></textarea></label>`;
  }
  if (field.type === "money") {
    return `<label class="money-custom-field money-custom-money">${label}${field.required ? " *" : ""}<span class="money-input-wrap"><span class="money-symbol">$</span><input type="text" inputmode="decimal" placeholder="0.00" name="${name}" data-custom-field="${fieldIndex}" data-money-input ${required} /></span></label>`;
  }
  const step = field.type === "number" ? `step="any"` : "";
  return `<label class="money-custom-field">${label}${field.required ? " *" : ""}<input type="${moneyFieldInputType(field.type)}" name="${name}" data-custom-field="${fieldIndex}" ${step} ${required} /></label>`;
}

function renderMoneyRequestLine(typeId, lineKey) {
  const requestType = state.moneyRequestTypes.find(t => t.id === typeId);
  if (!requestType) return "";
  const fields = requestType.fields || [];
  return `
    <div class="money-request-line" data-request-type-id="${typeId}" data-line-key="${lineKey}">
      <strong class="money-line-kind">${requestType.name}</strong>
      <label class="money-budget-code">Budget Code
        <input class="budget-code-input" data-budget-code placeholder="Code" />
      </label>
      <label class="money-budget-category">Budget Category
        <select class="budget-category-select" data-budget-category>${renderBudgetCategoryOptions()}</select>
      </label>
      ${fields.map((field, index) => renderMoneyRequestCustomField(field, typeId, lineKey, index)).join("")}
      <button class="secondary small money-remove-line" type="button" data-remove-money-line>Remove</button>
      <button class="secondary small money-add-line is-hidden" type="button" data-add-money-line="${typeId}">+</button>
    </div>
  `;
}

function isMoneyRequestLineComplete(line) {
  const code = line.querySelector("[data-budget-code]")?.value.trim();
  const category = line.querySelector("[data-budget-category]")?.value.trim();
  if (!code || !category) return false;
  const requiredFields = Array.from(line.querySelectorAll("input[required], textarea[required], select[required]"));
  return requiredFields.every(input => String(input.value || "").trim());
}

function updateMoneyRequestAddButtons() {
  document.querySelectorAll(".money-request-line").forEach(line => {
    const button = line.querySelector("[data-add-money-line]");
    if (!button) return;
    const alreadyUsed = line.dataset.addLineUsed === "true";
    button.classList.toggle("is-hidden", alreadyUsed || !isMoneyRequestLineComplete(line));
  });
}

function formatMoneyInput(input) {
  const cleaned = String(input.value || "").replace(/[^0-9.]/g, "");
  if (!cleaned) {
    input.value = "";
    return;
  }
  const amount = Number(cleaned);
  if (!Number.isFinite(amount)) return;
  input.value = amount.toFixed(2);
}

function updateBudgetBalanceHint(input) {
  const line = input.closest(".money-request-line"); if (!line) return;
  let hint = line.querySelector("[data-budget-balance-hint]");
  if (!hint) { hint = document.createElement("div"); hint.dataset.budgetBalanceHint = ""; hint.className="vv-budget-balance-hint"; line.appendChild(hint); }
  const code = line.querySelector("[data-budget-code]")?.value.trim().toLowerCase();
  const schoolId = document.querySelector('[name="requestSchoolId"]')?.value || getDefaultRequestSchoolId();
  const match = getFilteredBudgetCodesForCurrentRequest().find(c => String(c.code || "").trim().toLowerCase() === code);
  if(restrictedPilot()&&!hasToolPermission(state.session,"moneyRequests","processApproved")&&!hasToolPermission(state.session,"moneyRequests","addReceipts")) {hint.textContent=match?"Remaining balance is available to authorized reviewers.":"";return;}
  const balance = match ? getBudgetBalance(match, schoolId) : null;
  hint.innerHTML = match ? `<span>Total remaining <strong>${balance?.remaining != null ? formatCurrency(balance.remaining) : 'Not set'}</strong></span>` : '';
}

function syncBudgetFromCode(input) {
  const line = input.closest(".money-request-line, .receipt-line");
  const select = line?.querySelector("[data-budget-category]");
  if (!line || !select) return;
  const match = getFilteredBudgetCodesForCurrentRequest().find(c => String(c.code || "").trim().toLowerCase() === input.value.trim().toLowerCase());
  if (match) select.value = match.category || "";
  updateBudgetBalanceHint(input);
}

function syncBudgetFromCategory(select) {
  const line = select.closest(".money-request-line, .receipt-line");
  const codeInput = line?.querySelector("[data-budget-code]");
  if (!line || !codeInput) return;
  const match = getFilteredBudgetCodesForCurrentRequest().find(c => String(c.category || "") === String(select.value || ""));
  if (match) codeInput.value = match.code || "";
  updateBudgetBalanceHint(codeInput);
}

function formatMoneyDate(value) {
  if (!value) return "No date";
  const [y, m, d] = String(value).split("-");
  if (!y || !m || !d) return value;
  return `${m}/${d}/${y}`;
}

function getMoneyRequestTotal(request) {
  return (Array.isArray(request.items)?request.items.filter(x=>x&&typeof x==="object"):[]).reduce((total, item) => {
    return total + (Array.isArray(item.customFields)?item.customFields.filter(x=>x&&typeof x==="object"):[]).reduce((lineTotal, field) => {
      const label = safeLower(field.label || "");
      const raw = String(field.value || "").replace(/[^0-9.-]/g, "");
      const amount = Number(raw);
      if (!Number.isFinite(amount)) return lineTotal;
      if (field.type === "money" || label.includes("amount") || label.includes("total") || label.includes("cost")) {
        return lineTotal + amount;
      }
      return lineTotal;
    }, 0);
  }, 0);
}

function formatMoneyAmount(value) {
  return `$${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function passwordFieldHtml(name = "password", label = "Password", opts = {}) {
  const autocomplete = opts.autocomplete || "new-password";
  const minlength = opts.minlength ? ` minlength="${opts.minlength}"` : "";
  const inputmode = opts.inputmode ? ` inputmode="${opts.inputmode}"` : "";
  const maxlength = opts.maxlength ? ` maxlength="${opts.maxlength}"` : "";
  const pattern = opts.pattern ? ` pattern="${opts.pattern}"` : "";
  return `<label>${label}
    <div class="password-input-wrap">
      <input name="${name}" type="password" autocomplete="${autocomplete}"${minlength}${inputmode}${maxlength}${pattern} required />
      <button type="button" class="show-password-toggle" data-show-password aria-label="Show password">👁</button>
    </div>
  </label>`;
}

function modalErrorHtml() {
  return state.modal?.error ? `<div class="modal-error">${state.modal.error}</div>` : "";
}

function renderMoneyRequestDetails(request) {
  return `
    <div class="money-request-items">
      ${(Array.isArray(request.items)?request.items.filter(x=>x&&typeof x==="object"):[]).map(item => `
        <div class="money-request-item">
          <strong>${escapeHtml(item.requestTypeName || "Request")}</strong>
          <span>${escapeHtml(item.budgetCode || "No code")}</span>
          <span>${escapeHtml(item.budgetCategory || "No category")}</span>
          ${(Array.isArray(item.customFields)?item.customFields.filter(x=>x&&typeof x==="object"):[]).map(f => `<span><b>${escapeHtml(f.label || "Field")}:</b> ${escapeHtml(f.value || "—")}</span>`).join("")}
        </div>
      `).join("")}
      ${request.denialNote ? `<div class="denial-note"><b>Denied:</b> ${escapeHtml(request.denialNote)}</div>` : ""}
      ${(request.receipts || []).length ? `<div class="receipt-summary"><b>Receipts:</b> ${(request.receipts || []).length} attached</div>` : ""}
    </div>
  `;
}


function moneyStatusLabel(status) {
  const s = normalizeMoneyRequestStatus(status);
  if (s === "pendingDoso") return "Pending DOSO Approval";
  if (s === "pendingOwner") return "Pending Owner Approval";
  if (s === "finalApproved") return "Approved";
  if (s === "deniedByDoso") return "Denied by DOSO";
  if (s === "deniedByOwner") return "Denied by Owner";
  if (s === "selfDosoPasswordNeeded") return "Pending DOSO Approval";
  return s;
}

function renderMyMoneyRequests() {
  const mine = state.moneyRequests
    .filter(r => r.submittedByUid === state.session?.uid)
    .sort((a,b)=>String(b.todayDate || "").localeCompare(String(a.todayDate || "")));
  if (!mine.length) return `<div class="empty">You have not submitted any money requests yet.</div>`;
  return `<div class="money-request-queue my-money-requests">
    ${mine.map(request => {
      const isOpen = state.expandedMoneyRequestId === request.id;
      const status = normalizeMoneyRequestStatus(request.status);
      const canEdit = status === "deniedByDoso" || status === "deniedByOwner";
      return `<div class="money-request-card ${isOpen ? "open" : ""} ${canEdit ? "denied" : ""}">
        <div class="money-summary-row">
          <button class="money-request-summary" type="button" data-expand-money-request="${request.id}">
            <strong>${escapeHtml(moneyStatusLabel(status))}</strong>
            <span>${escapeHtml(getRequestSchoolName(request))}</span>
            <span>Submitted: ${escapeHtml(formatMoneyDate(request.todayDate))}</span>
            <span>Needed: ${escapeHtml(formatMoneyDate(request.requestedByDate))}</span>
            <b>${formatMoneyAmount(getMoneyRequestTotal(request))}</b>
          </button>
          <div class="money-summary-actions">
            ${canEdit ? `<button class="small" type="button" data-edit-denied-money-request="${request.id}">Edit & Resubmit</button>` : ""}
          </div>
        </div>
        ${request.denialNote ? `<div class="denial-note"><b>Note:</b> ${escapeHtml(request.denialNote)}</div>` : ""}
        ${isOpen ? renderMoneyRequestDetails(request) : ""}
      </div>`;
    }).join("")}
  </div>`;
}

function renderEditDeniedMoneyRequestModal(request) {
  if (!request) return "";
  return `
    <div class="modal-backdrop"><form class="modal card wide-modal" id="editDeniedMoneyRequestForm" data-request-id="${request.id}">
      <h2>Edit & Resubmit</h2>
      <p class="helper">Update the request, then resubmit it for approval.</p>
      ${request.denialNote ? `<div class="denial-note"><b>Denial note:</b> ${escapeHtml(request.denialNote)}</div>` : ""}
      <div class="grid three compact-dates">
        <label>Location<select name="requestSchoolId" required>${renderSchoolOptionsForUser(state.session, request.requestSchoolId)}</select></label>
        <label>Today’s Date<input name="todayDate" type="date" value="${todayIso()}" readonly /></label>
        <label>Date Requested By<input name="requestedByDate" type="date" value="${escapeHtml(request.requestedByDate || "")}" required /></label>
      </div>
      <div class="edit-money-items">
        ${(Array.isArray(request.items)?request.items.filter(x=>x&&typeof x==="object"):[]).map((item, i) => `
          <div class="money-request-line edit-money-line" data-edit-item-index="${i}">
            <strong class="money-line-kind">${escapeHtml(item.requestTypeName || "Request")}</strong>
            <label class="money-budget-code">Budget Code<input name="budgetCode_${i}" data-budget-code value="${escapeHtml(item.budgetCode || "")}" required /></label>
            <label class="money-budget-category">Budget Category<select name="budgetCategory_${i}" data-budget-category required>${renderBudgetCategoryOptions(item.budgetCategory || "")}</select></label>
            ${(Array.isArray(item.customFields)?item.customFields.filter(x=>x&&typeof x==="object"):[]).map((f, j) => {
              const name = `field_${i}_${j}`;
              const label = f.label || "Field";
              if (f.type === "money") return `<label class="money-custom-field money-custom-money">${escapeHtml(label)}<span class="money-input-wrap"><span class="money-symbol">$</span><input name="${escapeHtml(name)}" data-money-input inputmode="decimal" value="${escapeHtml(f.value || "")}" /></span></label>`;
              if (f.type === "longText" || f.type === "textarea") return `<label class="money-custom-field money-custom-wide">${escapeHtml(label)}<textarea name="${escapeHtml(name)}">${escapeHtml(f.value || "")}</textarea></label>`;
              return `<label class="money-custom-field">${escapeHtml(label)}<input name="${escapeHtml(name)}" value="${escapeHtml(f.value || "")}" /></label>`;
            }).join("")}
          </div>
        `).join("")}
      </div>
      <div class="actions"><button>Resubmit Request</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
    </form></div>`;
}

function requireMoneyPermission(key,schoolId){
  if(!state.session||!canOpenTool(state.session,"moneyRequests")||!hasToolPermission(state.session,"moneyRequests",key))throw Error("You do not have permission for this action.");
  if(!allowedSchoolIds().includes(schoolId))throw Error("This request is outside your assigned locations.");
}
function validateMoneySubmission(items,schoolId,form){
  requireMoneyPermission("submit",schoolId);
  if(!form.requestedByDate?.value||!form.todayDate?.value)throw Error("Please complete the dates.");
  validateMoneyItems(items,id=>state.moneyRequestTypes.find(t=>t.id===id),item=>{
    const code=state.budgetCodes.find(c=>String(c.code||"").trim().toLowerCase()===item.budgetCode.toLowerCase()&&c.category===item.budgetCategory&&budgetCodeAppliesToSchool(c,schoolId)&&canUseBudgetCode(c));
    if(code)item.budgetCode=String(code.code);return code;
  });
}
function moneyEventPatch(event,id,revision){
  return {lastEvent:event,lastEventId:id,lastActionByUid:state.session.uid,workflowRevision:revision,updatedAt:serverTimestamp()};
}
async function moneyTransaction(requestId,expected,event,patcher){
  const ref=doc(db,"moneyRequests",requestId),eventId=crypto.randomUUID();
  const record=await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(!snap.exists())throw Error("This request no longer exists.");
    const live={id:requestId,...snap.data()};
    if(expected&&(!expected.includes(moneyStage(live.status))))throw Error("This request changed. Refresh its queue before trying again.");
    const patch=patcher(live);
    const next={...patch,...moneyEventPatch(event,eventId,(live.workflowRevision||0)+1)};
    tx.update(ref,next);
    return {...live,...next};
  });
  const failures=await sendMoneyEvent(record,event,eventId).catch(err=>{console.warn("Money alert failed",err);return 1;});
  return {record,failures};
}
async function saveEditedDeniedMoneyRequest(form) {
  const requestId = form.dataset.requestId;
  const request = state.moneyRequests.find(r => r.id === requestId);
  if (!request) throw new Error("Request not found.");
  const items = (Array.isArray(request.items)?request.items.filter(x=>x&&typeof x==="object"):[]).map((item, i) => ({
    ...item,
    budgetCode: form[`budgetCode_${i}`]?.value?.trim() || "",
    budgetCategory: form[`budgetCategory_${i}`]?.value?.trim() || "",
    customFields: (Array.isArray(item.customFields)?item.customFields.filter(x=>x&&typeof x==="object"):[]).map((f, j) => ({ ...f, value: form[`field_${i}_${j}`]?.value || "" }))
  }));
  const requestSchoolId = form.requestSchoolId.value;
  validateMoneySubmission(items,requestSchoolId,form);
  const result=await moneyTransaction(requestId,["deniedByDoso","deniedByOwner"],"resubmitted",live=>{
    if(live.submittedByUid!==state.session.uid)throw Error("Only the requester may resubmit.");
    requireMoneyPermission("submit",live.requestSchoolId);
    if((live.workflowRevision||0)!==(request.workflowRevision||0))throw Error("This request was changed. Reopen the latest version.");
    return {status:"pendingDoso",requestSchoolId,requestSchoolName:getSchoolNameById(requestSchoolId),todayDate:form.todayDate.value,requestedByDate:form.requestedByDate.value,schoolIds:[requestSchoolId],items,denialNote:"",deniedByUid:"",deniedByName:"",deniedAt:null,dosoApprovedByUid:null,dosoApprovedByName:"",dosoApprovedAt:null,ownerApprovedByUid:null,ownerApprovedByName:"",ownerApprovedAt:null};
  });
  state.modal=null;state.moneyRequestsTab="myRequests";await finishMoneyMutation("Request resubmitted.",result.failures);
}

async function denyMoneyRequest(requestId,stage,note){
  const request=state.moneyRequests.find(r=>r.id===requestId);
  if(!request||!["pendingDoso","pendingOwner"].includes(stage))throw Error("Request not found.");
  if(!note||note.length>4000)throw Error("Enter a denial note (up to 4,000 characters).");
  requireMoneyPermission(moneyPermission(stage),request.requestSchoolId);
  const result=await moneyTransaction(requestId,[stage],"denied",live=>{
    requireMoneyPermission(moneyPermission(stage),live.requestSchoolId);
    if((live.workflowRevision||0)!==(request.workflowRevision||0))throw Error("Request changed. Review it before denying.");
    return {status:stage==="pendingDoso"?"deniedByDoso":"deniedByOwner",denialNote:note,deniedByUid:state.session.uid,deniedByName:getUserUsedName(state.session),deniedAt:serverTimestamp()};
  });
  state.modal=null;state.moneyRequestsTab=stage;await finishMoneyMutation("Request denied with note.",result.failures);
}

function renderReceiptLine(line = {}, index = 0) {
  return `
    <div class="receipt-line" data-receipt-line>
      <label>Description<input name="receiptDescription_${index}" value="${escapeHtml(line.description || "")}" placeholder="Item / note" required /></label>
      <label>Amount<span class="money-input-wrap"><span class="money-symbol">$</span><input name="receiptAmount_${index}" data-money-input inputmode="decimal" value="${escapeHtml(line.amount || "")}" placeholder="0.00" required /></span></label>
      <label>Budget Code<input name="receiptBudgetCode_${index}" data-budget-code placeholder="Code" required /></label>
      <label>Budget Category<select name="receiptBudgetCategory_${index}" data-budget-category required><option value="">Choose category</option>${getFilteredBudgetCodesForCurrentRequest().map(b => `<option value="${escapeHtml(b.category || "")}">${escapeHtml(b.code || "")} — ${escapeHtml(b.category || "")}</option>`).join("")}</select></label>
      <button class="secondary small" type="button" data-remove-receipt-line>Remove</button>
    </div>
  `;
}

function renderReceiptCaptureForm(request) {
  if (!request) return `<div class="empty">Choose a request to add receipts.</div>`;
  return `
    <form id="receiptUploadForm" class="receipt-form" data-receipt-request-id="${request.id}">
      <div class="receipt-form-header">
        <div>
          <h3>Add Receipt</h3>
          <p class="helper">Attach/take a receipt photo, then enter each receipt item as its own line so every item can have its own budget code.</p>
        </div>
        <button class="secondary small" type="button" data-expand-money-request="${request.id}">View PO Details</button>
      </div>
      <div class="grid three">
        <label>Receipt Photo
          <input type="file" name="receiptImage" accept="image/*" capture="environment" />
        </label>
        <label>Vendor / Store
          <input name="receiptVendor" placeholder="Vendor name" />
        </label>
        <label>Receipt Date
          <input name="receiptDate" type="date" value="${todayIso()}" />
        </label>
      </div>
      <div class="receipt-lines" id="receiptLines">
        ${renderReceiptLine({}, 0)}
      </div>
      <div class="actions" style="justify-content:flex-start;">
        <button class="secondary small" type="button" data-add-receipt-line>Add receipt line</button>
        <button type="submit">Save Receipt</button>
      </div>
    </form>
  `;
}

function renderReceiptQueue(canAddReceipts) {
  const requests = state.moneyRequests
    .filter(r => normalizeMoneyRequestStatus(r.status) === "finalApproved")
    .filter(r => userCanSeeMoneyRequestForStage(r, "receipts"))
    .sort((a, b) => String(b.ownerApprovedAt?.seconds || b.todayDate || "").localeCompare(String(a.ownerApprovedAt?.seconds || a.todayDate || "")));
  if (!requests.length) return `<div class="empty">No owner-approved money requests are ready for receipts yet.</div>`;
  const activeId = state.activeReceiptRequestId || requests[0].id;
  const active = requests.find(r => r.id === activeId) || requests[0];
  state.activeReceiptRequestId = active.id;
  return `
    <div class="receipt-workspace">
      <div class="receipt-request-list">
        ${requests.map(request => `<button type="button" class="receipt-request-button ${request.id === active.id ? "active" : ""}" data-receipt-request="${request.id}">
          <strong>${escapeHtml(request.submittedByName || "Unknown requester")}</strong>
          <span>${escapeHtml(formatMoneyDate(request.requestedByDate))} • ${formatMoneyAmount(getMoneyRequestTotal(request))}</span>
          <small>${(request.receipts || []).length ? `${(request.receipts || []).length} receipt(s)` : "No receipts yet"}</small>
        </button>`).join("")}
      </div>
      <div class="receipt-request-detail">
        ${renderMoneyRequestDetails(active)}
        ${canAddReceipts ? renderReceiptCaptureForm(active) : ""}
      </div>
    </div>
  `;
}

async function resizeReceiptImage(file) {
  if (!file) return "";
  return resizeToolImage(file);
}

async function saveReceiptForMoneyRequest(form) {
  const requestId = form.dataset.receiptRequestId;
  const request = state.moneyRequests.find(r => r.id === requestId);
  if (!request) throw new Error("Could not find that money request.");
  const lineEls = Array.from(form.querySelectorAll("[data-receipt-line]"));
  const lines = lineEls.map((line, index) => ({
    description: line.querySelector(`[name="receiptDescription_${index}"]`)?.value.trim() || "",
    amount: line.querySelector(`[name="receiptAmount_${index}"]`)?.value.trim() || "",
    budgetCode: line.querySelector(`[name="receiptBudgetCode_${index}"]`)?.value.trim() || "",
    budgetCategory: line.querySelector(`[name="receiptBudgetCategory_${index}"]`)?.value.trim() || ""
  })).filter(line => line.description || line.amount || line.budgetCode || line.budgetCategory);
  if(!lines.length||lines.length>50)throw Error("Add between 1 and 50 receipt lines.");
  requireMoneyPermission("addReceipts",request.requestSchoolId);
  for(const line of lines){
    if(!line.description||!/^\d+(\.\d{1,2})?$/.test(line.amount)||!Number.isFinite(Number(line.amount))||!line.budgetCode||!state.budgetCodes.some(c=>String(c.code||"").toLowerCase()===line.budgetCode.toLowerCase()&&c.category===line.budgetCategory&&budgetCodeAppliesToSchool(c,request.requestSchoolId)&&canUseBudgetCode(c)))throw Error("Each receipt line needs a description, valid amount and matching budget code.");
  }
  for(const line of lines)line.budgetCode=String(state.budgetCodes.find(c=>String(c.code||"").toLowerCase()===line.budgetCode.toLowerCase()&&c.category===line.budgetCategory&&budgetCodeAppliesToSchool(c,request.requestSchoolId)&&canUseBudgetCode(c)).code);
  const imageData = await resizeReceiptImage(form.receiptImage?.files?.[0]);
  const receipt = {
    vendor: form.receiptVendor?.value.trim() || "",
    receiptDate: form.receiptDate?.value || todayIso(),
    imageData,
    lines,
    addedByUid: state.session?.uid || null,
    addedByName: `${state.session?.firstName || ""} ${state.session?.lastName || ""}`.trim(),
    addedAtMs: Date.now()
  };
  const result=await moneyTransaction(requestId,["finalApproved"],"receipt",live=>{
    requireMoneyPermission("addReceipts",live.requestSchoolId);
    const receipts=[...(live.receipts||[]),receipt];
    if(new TextEncoder().encode(JSON.stringify({...live,receipts})).length>900000)throw Error("This request is approaching its storage limit. Ask an administrator to archive the receipts before adding more.");
    return {receipts};
  });
  await finishMoneyMutation("Receipt saved.",result.failures);
}

function normalizeMoneyRequestStatus(status) {
  const value = String(status || "pendingDoso");
  if (value === "pending") return "pendingDoso";
  if (value === "approved") return "pendingOwner";
  if (value === "selfDosoPasswordNeeded") return "pendingDoso";
  return value;
}

function moneyQueueTitle(status) {
  if (status === "pendingDoso") return "Pending DOSO approval";
  if (status === "pendingOwner") return "Pending owner approval";
  if (status === "finalApproved") return "approved";
  return status;
}

function renderMoneyRequestQueue(status, canApproveDoso, canApproveOwner) {
  const requests = state.moneyRequests
    .filter(r => {
      const normalized = normalizeMoneyRequestStatus(r.status);
      if (status === "pendingDoso") return normalized === "pendingDoso";
      if (status === "pendingOwner") return normalized === "pendingOwner";
      if (status === "finalApproved") return normalized === "finalApproved";
      return normalized === status;
    })
    .filter(r => userCanSeeMoneyRequestForStage(r, status))
    .sort((a, b) => String(b.todayDate || "").localeCompare(String(a.todayDate || "")));
  if (!requests.length) return `<div class="empty">No ${moneyQueueTitle(status)} money requests yet.</div>`;
  const canBulk = requests.length > 1 && ((status === "pendingDoso" && canApproveDoso) || (status === "pendingOwner" && canApproveOwner));
  const selected = new Set(state.selectedMoneyApprovalIds || []);
  const approveLabel = status === "pendingDoso" ? "DOSO Approve" : "Owner Approve";
  const renderRequestCard = (request) => {
    const isOpen = state.expandedMoneyRequestId === request.id;
    const total = getMoneyRequestTotal(request);
    return `<div class="money-request-card ${isOpen ? "open" : ""}">
      <div class="money-summary-row">
        ${canBulk ? `<label class="bulk-check"><input type="checkbox" data-select-money-approval="${request.id}" ${selected.has(request.id) ? "checked" : ""} /> Select</label>` : ""}
        <button class="money-request-summary" type="button" data-expand-money-request="${request.id}">
          <strong>${escapeHtml(request.submittedByName || "Unknown requester")}</strong>
          <span>${escapeHtml(getRequestSchoolName(request))}</span>
          <span>Submitted: ${escapeHtml(formatMoneyDate(request.todayDate))}</span>
          <span>Needed: ${escapeHtml(formatMoneyDate(request.requestedByDate))}</span>
          <b>${formatMoneyAmount(total)}</b>
        </button>
        <div class="money-summary-actions">
          ${status === "pendingDoso" && canApproveDoso ? `<button class="small" type="button" data-doso-approve-money-request="${request.id}">DOSO Approve</button><button class="secondary small" type="button" data-deny-money-request="${request.id}" data-deny-stage="pendingDoso">Deny</button>` : ""}
          ${status === "pendingOwner" && canApproveOwner ? `<button class="small" type="button" data-owner-approve-money-request="${request.id}">Owner Approve</button><button class="secondary small" type="button" data-deny-money-request="${request.id}" data-deny-stage="pendingOwner">Deny</button>` : ""}
          ${status === "finalApproved" && canApproveOwner ? `<button class="secondary small" type="button" disabled>Final Approved</button>` : ""}
        </div>
      </div>
      ${isOpen ? renderMoneyRequestDetails(request) : ""}
    </div>`;
  };
  let body = "";
  if (status === "pendingOwner") {
    const groups = new Map();
    requests.forEach(r => {
      const name = getRequestSchoolName(r);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(r);
    });
    body = Array.from(groups.entries()).map(([name, list]) => `<div class="location-request-group"><h3>${escapeHtml(name)}</h3>${list.map(renderRequestCard).join("")}</div>`).join("");
  } else {
    body = requests.map(renderRequestCard).join("");
  }
  return `<div class="money-request-queue ${canBulk ? "bulk-mode" : ""}">${body}</div>${canBulk && selected.size ? `<button class="floating-approve-button" type="button" data-bulk-money-approve="${status}">${approveLabel} (${selected.size})</button>` : ""}`;
}

function openApprovalPasswordModal(ids, stage) {
  state.modal = { type: "approvalPassword", ids, stage, error: "" };
  renderCurrentView();
}

async function completeApprovalPassword(password) {
  if (!password) {
    state.modal = { ...state.modal, error: "Enter your password to approve." };
    renderCurrentView();
    return;
  }
  if(!auth.currentUser||auth.currentUser.uid!==state.session.uid)throw Error("Sign in again.");
  await reauthenticateWithCredential(auth.currentUser,EmailAuthProvider.credential(auth.currentUser.email,password));
  await auth.currentUser.getIdToken(true);
  const ids = state.modal.ids || [];
  const stage = state.modal.stage;
  state.modal = null;
  await approveMoneyRequests(ids, stage, true);
}

async function completeNukeMoneyRequests(password) {
  if(leaderPilotEnabled)throw Error("Bulk testing cleanup is disabled during the leader pilot.");
  if (!password) {
    state.modal = { ...state.modal, error: "Enter your password to delete money requests." };
    renderCurrentView();
    return;
  }
  await signInWithEmailAndPassword(auth, state.session.fakeEmail, password);
  const snap = await getDocs(collection(db, "moneyRequests"));
  await Promise.all(snap.docs.map(d => deleteDoc(doc(db, "moneyRequests", d.id))));
  state.moneyRequests = [];
  state.selectedMoneyApprovalIds = [];
  state.expandedMoneyRequestId = "";
  state.modal = null;
  await loadMoneyRequests();
  showToast(`Deleted ${snap.docs.length} money request${snap.docs.length === 1 ? "" : "s"}.`);
  renderSystemAdmin();
}

async function approveMoneyRequests(ids,stage,passwordVerified=false){
  if(!["pendingDoso","pendingOwner"].includes(stage))throw Error("Invalid approval stage.");
  ids=[...new Set(ids)];
  if(!passwordVerified){openApprovalPasswordModal(ids,stage);return;}
  const isDoso=stage==="pendingDoso";let approved=0,failures=0,rejected=0;
  for(const id of ids){
    const shown=state.moneyRequests.find(r=>r.id===id);
    try{
      const result=await moneyTransaction(id,[stage],isDoso?"dosoApproved":"ownerApproved",live=>{
        requireMoneyPermission(moneyPermission(stage),live.requestSchoolId);
        if(!shown||(live.workflowRevision||0)!==(shown.workflowRevision||0))throw Error("Request changed since it was reviewed.");
        const who=getUserUsedName(state.session);
        return isDoso?{status:"pendingOwner",dosoApprovedByUid:state.session.uid,dosoApprovedByName:who,dosoApprovedAt:serverTimestamp()}:{status:"finalApproved",ownerApprovedByUid:state.session.uid,ownerApprovedByName:who,ownerApprovedAt:serverTimestamp()};
      });
      approved++;failures+=result.failures;
    }catch(err){rejected++;console.warn("Approval skipped",id,err);}
  }
  state.selectedMoneyApprovalIds=[];state.moneyRequestsTab=stage;state.expandedMoneyRequestId="";
  await finishMoneyMutation(`${approved} request(s) approved.${rejected?` ${rejected} could not be approved; review the refreshed queue.`:""}`,failures);
}

async function submitMoneyRequest(form) {
  const lines = Array.from(form.querySelectorAll(".money-request-line"));
  if (!lines.length) throw new Error("Choose at least one money request type.");

  const items = lines.map(line => {
    const typeId = line.dataset.requestTypeId;
    const requestType = state.moneyRequestTypes.find(t => t.id === typeId);
    const customFields = (requestType?.fields || []).map((field, index) => {
      const input = line.querySelector(`[data-custom-field="${index}"]`);
      return { label: field.label || "Custom Field", type: field.type || "text", required: !!field.required, value: input?.value || "" };
    });
    return {
      requestTypeId: typeId,
      requestTypeName: requestType?.name || "Money Request",
      budgetCode: line.querySelector("[data-budget-code]")?.value.trim() || "",
      budgetCategory: line.querySelector("[data-budget-category]")?.value.trim() || "",
      customFields
    };
  });

  const requestSchoolId = form.requestSchoolId?.value || getDefaultRequestSchoolId();
  validateMoneySubmission(items,requestSchoolId,form);
  const canAutoApproveDoso=hasToolPermission(state.session,"moneyRequests","approvePending")&&allowedSchoolIds().includes(requestSchoolId);
  const newRequestRef=doc(collection(db,"moneyRequests")),eventId=crypto.randomUUID();
  const record={status:"pendingDoso",requestSchoolId,requestSchoolName:getSchoolNameById(requestSchoolId),todayDate:form.todayDate.value,requestedByDate:form.requestedByDate.value,submittedByUid:state.session.uid,submittedByName:getUserUsedName(state.session),schoolIds:[requestSchoolId],items,createdAt:serverTimestamp(),...moneyEventPatch("submitted",eventId,1)};
  await setDoc(newRequestRef,record);
  const failures=await sendMoneyEvent({...record,id:newRequestRef.id},"submitted",eventId).catch(err=>{console.warn("Submit alert failed",err);return 1;});
  state.modal=canAutoApproveDoso?{type:"selfDosoApproval",ids:[newRequestRef.id],stage:"pendingDoso",error:""}:null;
  state.moneyRequestsTab="myRequests";state.expandedMoneyRequestId=newRequestRef.id;
  await finishMoneyMutation("Money request submitted.",failures);
}

function renderMoneyRequestsTool() {
  if(!canOpenTool(state.session,"moneyRequests")){renderHome();return;}
  state.currentView = "moneyRequests";

  const permissionUser = getPermissionUser(state.session);
  const canSubmit = hasToolPermission(permissionUser, "moneyRequests", "submit") || hasFullDevAccess(state.session);
  const canApproveDoso = hasToolPermission(permissionUser, "moneyRequests", "approvePending") || hasFullDevAccess(state.session);
  const canApproveOwner = hasToolPermission(permissionUser, "moneyRequests", "processApproved") || hasFullDevAccess(state.session);
  const canAddReceipts = hasToolPermission(permissionUser, "moneyRequests", "addReceipts") || hasFullDevAccess(state.session);
  const availableTabs = [
    ...(canSubmit ? ["submit", "myRequests"] : []),
    ...(canApproveDoso ? ["pendingDoso"] : []),
    ...(canApproveOwner ? ["pendingOwner", "finalApproved"] : []),
    ...(canAddReceipts ? ["receipts"] : [])
  ];
  if (!availableTabs.includes(state.moneyRequestsTab)) {
    state.moneyRequestsTab = availableTabs[0] || "submit";
  }
  const activeTab = state.moneyRequestsTab || "submit";

  $app.innerHTML = pageShell(`
    <section class="card">
      <div class="actions" style="justify-content:space-between;align-items:flex-start;">
        <div>
          <h2>Money Requests</h2>
          <p class="helper">Submit, review, and approve money requests.</p>
        </div>
        <button class="secondary small" data-action="home" type="button">Back Home</button>
      </div>

      <div class="tab-row money-workspace-tabs">
        ${canSubmit ? `<button class="${activeTab === "submit" ? "active" : ""}" data-money-queue-tab="submit" type="button">Money Requests</button><button class="${activeTab === "myRequests" ? "active" : ""}" data-money-queue-tab="myRequests" type="button">My Requests</button>` : ""}
        ${canApproveDoso ? `<button class="${activeTab === "pendingDoso" ? "active" : ""}" data-money-queue-tab="pendingDoso" type="button">Pending DOSO Approval</button>` : ""}
        ${canApproveOwner ? `<button class="${activeTab === "pendingOwner" ? "active" : ""}" data-money-queue-tab="pendingOwner" type="button">Pending Owner Approval</button>` : ""}
        ${canApproveOwner ? `<button class="${activeTab === "finalApproved" ? "active" : ""}" data-money-queue-tab="finalApproved" type="button">Approved</button>` : ""}
        ${canAddReceipts ? `<button class="${activeTab === "receipts" ? "active" : ""}" data-money-queue-tab="receipts" type="button">Approved Requests</button>` : ""}
      </div>

      ${activeTab === "submit" && canSubmit ? `
        <form id="moneyRequestSubmissionForm" class="money-request-form compact">
          <div class="grid three compact-dates">
            <label>Location
              <select name="requestSchoolId" required>${renderSchoolOptionsForUser(state.session)}</select>
            </label>
            <label>Today’s Date
              <input name="todayDate" type="date" value="${todayIso()}" readonly />
            </label>
            <label>Date Requested By
              <input name="requestedByDate" type="date" required />
            </label>
          </div>

          <div class="money-type-picker compact">
            <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;">
              ${state.moneyRequestTypes.length ? state.moneyRequestTypes.map(t => `
                <button class="secondary money-type-button" type="button" data-money-request-toggle="${t.id}">${t.name}</button>
              `).join("") : `<div class="empty">No request types have been added yet.</div>`}
            </div>
          </div>

          <div id="moneyRequestLineSections" class="money-line-sections"></div>

          <div class="actions" style="justify-content:flex-end;">
            <button type="submit">Submit Money Request</button>
          </div>
        </form>
      ` : ""}

      ${activeTab === "myRequests" && canSubmit ? renderMyMoneyRequests() : ""}
      ${activeTab === "pendingDoso" ? renderMoneyRequestQueue("pendingDoso", canApproveDoso, canApproveOwner) : ""}
      ${activeTab === "pendingOwner" ? renderMoneyRequestQueue("pendingOwner", canApproveDoso, canApproveOwner) : ""}
      ${activeTab === "finalApproved" ? renderMoneyRequestQueue("finalApproved", canApproveDoso, canApproveOwner) : ""}
      ${activeTab === "receipts" && canAddReceipts ? renderReceiptQueue(canAddReceipts) : ""}
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}



function renderBudgetCodeSchoolSummary(code) {
  if (code.allSchools !== false) return "All schools";
  const ids = Array.isArray(code.schoolIds) ? code.schoolIds : [];
  return ids.length ? ids.map(getSchoolNameById).join(", ") : "No schools selected";
}

function renderBudgetCodesManager() {
  return `
    <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;">
      <button data-modal="addBudgetCode">Add Budget Code</button>
      <button class="secondary" data-modal="bulkBudgetCodes">Update All Budget Codes</button>
    </div>
    <div class="name-grid admin-name-grid">
      ${state.budgetCodes.length ? state.budgetCodes.map(c => `
        <div class="vv-budget-code-card">
          <button class="name-button" data-edit-budget-code="${escapeHtml(c.id)}" type="button">
            ${escapeHtml(c.category || 'Untitled category')}
            <span>${escapeHtml(c.code)} · ${escapeHtml(renderBudgetCodeSchoolSummary(c))} · ${escapeHtml(c.budgetFormula || 'No formula')} · ${c.monthlyRollover ? 'Rollover' : 'No rollover'}</span>
          </button>
          ${renderBudgetBalanceForCode(c)}
        </div>
      `).join("") : `<div class="empty grid-empty">No budget codes yet.</div>`}
    </div>
  `;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
}

function moneyAmountFromItem(item) {
  let total = 0;
  (item.customFields || []).forEach(f => {
    if (String(f.type || "").toLowerCase() === "money") total += Number(String(f.value || "").replace(/[^0-9.-]/g, "")) || 0;
  });
  return total;
}
function getRequestTotalNumber(request) {
  return (request.items || []).reduce((sum, item) => sum + moneyAmountFromItem(item), 0);
}

// Budget analytics: calendar-based periods and approval-date attribution.
// Current formulas/enrollment are estimates for historical periods until snapshots exist.
function budgetAnalyticsWindow(period, offset) {
  const now=new Date(), d=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const addDays=(date,n)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n);
  let start,end;
  if(period==="day"){start=addDays(d,offset);end=addDays(start,1);}
  else if(period==="week"){start=addDays(d,-((d.getDay()+6)%7)+offset*7);end=addDays(start,7);}
  else if(period==="month"){start=new Date(d.getFullYear(),d.getMonth()+offset,1);end=new Date(start.getFullYear(),start.getMonth()+1,1);}
  else if(period==="half"){const half=Math.floor(d.getMonth()/6)+offset;start=new Date(d.getFullYear(),half*6,1);end=new Date(start.getFullYear(),start.getMonth()+6,1);}
  else {start=new Date(d.getFullYear()+offset,0,1);end=new Date(start.getFullYear()+1,0,1);}
  const fmt=x=>x.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
  return {start,end,label:fmt(start)+" – "+fmt(addDays(end,-1)),months:(end.getFullYear()-start.getFullYear())*12+end.getMonth()-start.getMonth()};
}
function budgetAnalyticsPie(rows) {
  const positive=rows.filter(r=>r.spent>0), total=positive.reduce((n,r)=>n+r.spent,0);
  if(!total)return '<div class="empty">No approved spending with dates in this period.</div>';
  const colors=["#318a79","#da9b47","#7d8ed1","#b86f96","#75a0bd","#b1a055","#a67c6b","#6fae90"];
  let at=0;
  const stops=positive.map((r,i)=>{const next=at+r.spent/total*100;const stop=`${colors[i%colors.length]} ${at.toFixed(3)}% ${next.toFixed(3)}%`;at=next;return stop;});
  return `<div class="vv-analytics-pie-wrap"><div class="vv-analytics-pie" role="img" aria-label="Spending distribution" style="background:conic-gradient(${stops.join(",")})"><div>${formatCurrency(total)}<small>approved</small></div></div><div class="vv-analytics-legend">${positive.map((r,i)=>`<div><i style="background:${colors[i%colors.length]}"></i><span>${escapeHtml(r.label)}</span><strong>${(r.spent/total*100).toFixed(1)}%</strong></div>`).join("")}</div></div>`;
}
function renderBudgetAnalyticsPanel() {
  const cfg=state.budgetAnalytics || (state.budgetAnalytics={period:"month",offset:0,school:"all",chart:"bars",metric:"spent"});
  const window=budgetAnalyticsWindow(cfg.period,cfg.offset);
  const schools=state.schools.filter(sc=>cfg.school==="all"||sc.id===cfg.school);
  const rows=[];
  const now=new Date();
  const months=window.months;
  for(const code of state.budgetCodes)for(const school of schools){
    if(!budgetCodeAppliesToSchool(code,school.id))continue;
    const monthly=getMonthlyBudgetAllocation(code,school.id);
    // Allocation for day/week is prorated over the overlapping calendar months.
    let allocated=0;
    if(monthly!==null){
      let cursor=new Date(window.start);
      while(cursor<window.end){
        const next=new Date(cursor.getFullYear(),cursor.getMonth()+1,1);
        const segmentEnd=new Date(Math.min(next.getTime(),window.end.getTime()));
        const days=(segmentEnd-cursor)/86400000;
        const daysInMonth=new Date(cursor.getFullYear(),cursor.getMonth()+1,0).getDate();
        allocated+=monthly*days/daysInMonth;
        cursor=segmentEnd;
      }
    }
    const balance=getBudgetBalance(code,school.id);
    rows.push({code,school,label:`${code.code||code.category||"Unnamed"} · ${school.name}`,spent:0,pending:0,allocated:monthly===null?null:allocated,remaining:balance?.remaining??null});
  }
  let undated=0, unmatched=0, approvedCount=0;
  const requestTotal=(req)=>getRequestTotalNumber(req);
  for(const req of state.moneyRequests){
    const status=normalizeMoneyRequestStatus(req.status);
    if(status!=="finalApproved")continue;
    if(cfg.school!=="all"&&req.requestSchoolId!==cfg.school)continue;
    const date=budgetRequestDate(req);
    if(!date){undated++;continue;}
    if(date<window.start||date>=window.end)continue;
    approvedCount++;
    for(const item of req.items||[]){
      const amount=moneyAmountFromItem(item);
      const row=rows.find(r=>r.school.id===req.requestSchoolId&&String(r.code.code||"").trim().toLowerCase()===String(item.budgetCode||"").trim().toLowerCase());
      if(row)row.spent+=amount;else unmatched+=amount;
    }
  }
  for(const req of state.moneyRequests){
    const status=normalizeMoneyRequestStatus(req.status);
    if(status==="finalApproved"||status==="denied")continue;
    if(cfg.school!=="all"&&req.requestSchoolId!==cfg.school)continue;
    const date=budgetRequestDate(req);
    if(!date||date<window.start||date>=window.end)continue;
    for(const item of req.items||[]){
      const row=rows.find(r=>r.school.id===req.requestSchoolId&&String(r.code.code||"").trim().toLowerCase()===String(item.budgetCode||"").trim().toLowerCase());
      if(row)row.pending+=moneyAmountFromItem(item);
    }
  }
  const sum=key=>rows.reduce((n,r)=>n+(r[key]||0),0);
  const allocated=sum("allocated"),spent=sum("spent"),pending=sum("pending");
  const active=rows.filter(r=>r.spent>0).length;
  const unused=rows.filter(r=>r.allocated!==null&&r.spent===0).length;
  const utilization=allocated>0?spent/allocated*100:null;
  const sorted=[...rows].sort((a,b)=>(cfg.metric==="remaining"?(b.remaining??-Infinity)-(a.remaining??-Infinity):cfg.metric==="utilization"?((b.allocated?b.spent/b.allocated:0)-(a.allocated?a.spent/a.allocated:0)):b.spent-a.spent));
  const chartValue=r=>cfg.metric==="remaining"?Math.max(0,r.remaining||0):cfg.metric==="utilization"?(r.allocated?100*r.spent/r.allocated:0):r.spent;
  const max=Math.max(1,...sorted.map(chartValue));
  const fmtVal=r=>cfg.metric==="utilization"?(r.allocated?(r.spent/r.allocated*100).toFixed(1)+"%":"—"):formatCurrency(chartValue(r));
  const chart=cfg.chart==="pie"?budgetAnalyticsPie(sorted):cfg.chart==="table"
    ?`<div class="vv-analytics-table-scroll"><table class="vv-analytics-table"><thead><tr><th>Budget / Campus</th><th>Allocation*</th><th>Approved</th><th>Pending</th><th>Current remaining</th><th>Used*</th></tr></thead><tbody>${sorted.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td>${r.allocated===null?"—":formatCurrency(r.allocated)}</td><td>${formatCurrency(r.spent)}</td><td>${formatCurrency(r.pending)}</td><td>${r.remaining===null?"—":formatCurrency(r.remaining)}</td><td>${r.allocated?(r.spent/r.allocated*100).toFixed(1)+"%":"—"}</td></tr>`).join("")}</tbody></table></div>`
    :`<div class="vv-analytics-bars">${sorted.map(r=>`<div class="vv-analytics-bar-row"><div class="vv-analytics-bar-heading"><span>${escapeHtml(r.label)}</span><strong>${fmtVal(r)}</strong></div><div class="vv-analytics-track"><div style="width:${Math.min(100,Math.max(0,chartValue(r)/max*100))}%"></div></div></div>`).join("")||'<div class="empty">No budgets match these filters.</div>'}</div>`;
  return `<div class="vv-analytics-dashboard">
    <div class="vv-analytics-controls">
      <label>Period<select data-budget-analytics-filter="period">${[["day","Day"],["week","Week"],["month","Month"],["half","Biannual (6 months)"],["year","Year"]].map(([v,l])=>`<option value="${v}" ${cfg.period===v?"selected":""}>${l}</option>`).join("")}</select></label>
      <div class="vv-analytics-period-nav"><button type="button" data-budget-analytics-step="-1" aria-label="Previous period">‹</button><strong>${escapeHtml(window.label)}</strong><button type="button" data-budget-analytics-step="1" aria-label="Next period" ${cfg.offset>=0?"disabled":""}>›</button><button type="button" data-budget-analytics-reset>Today</button></div>
      <label>Campus<select data-budget-analytics-filter="school"><option value="all">All campuses</option>${state.schools.map(sc=>`<option value="${escapeHtml(sc.id)}" ${cfg.school===sc.id?"selected":""}>${escapeHtml(sc.name)}</option>`).join("")}</select></label>
    </div>
    <div class="analytics-grid">
      <div class="metric-card"><strong>Period allocation*</strong><b>${formatCurrency(allocated)}</b><span>Calculated from current enrollment</span></div>
      <div class="metric-card"><strong>Approved spending</strong><b>${formatCurrency(spent)}</b><span>${approvedCount} approved request(s)</span></div>
      <div class="metric-card"><strong>Pending requests</strong><b>${formatCurrency(pending)}</b><span>Not deducted from approved spending</span></div>
      <div class="metric-card"><strong>Budget utilization*</strong><b>${utilization===null?"—":utilization.toFixed(1)+"%"}</b><span>${active} used · ${unused} unused budgets</span></div>
    </div>
    <div class="card subtle-card">
      <div class="vv-analytics-chart-controls"><h3>Budget breakdown</h3><label>Show<select data-budget-analytics-filter="metric"><option value="spent" ${cfg.metric==="spent"?"selected":""}>Approved spending</option><option value="remaining" ${cfg.metric==="remaining"?"selected":""}>Current remaining</option><option value="utilization" ${cfg.metric==="utilization"?"selected":""}>Utilization</option></select></label><label>View<select data-budget-analytics-filter="chart"><option value="bars" ${cfg.chart==="bars"?"selected":""}>Budget bars</option><option value="pie" ${cfg.chart==="pie"?"selected":""}>Pie chart (spending)</option><option value="table" ${cfg.chart==="table"?"selected":""}>Detailed table</option></select></label></div>
      ${cfg.chart==="pie"&&cfg.metric!=="spent"?'<p class="helper">Pie chart shows the distribution of approved spending, regardless of the Show filter.</p>':""}
      ${chart}
    </div>
    <div class="card subtle-card"><h3>Budget adjustment opportunities</h3>
      <p class="helper">Review budgets with little or no spending before changing their allocation. Rollover balances may be useful reserves.</p>
      ${rows.filter(r=>r.code.monthlyRollover&&r.allocated!==null&&r.spent<r.allocated*.25).sort((a,b)=>(b.remaining||0)-(a.remaining||0)).slice(0,8).map(r=>`<div class="analytics-row"><span>${escapeHtml(r.label)} <small>· rollover · ${r.allocated?(r.spent/r.allocated*100).toFixed(0):0}% used</small></span><strong>${r.remaining===null?"—":formatCurrency(r.remaining)} remaining</strong></div>`).join("")||'<div class="empty">No low-use rollover budgets in this period.</div>'}
    </div>
    <p class="helper">*Historical allocations and utilization are estimates based on current enrollment and formulas; monthly snapshots are not yet stored. Current remaining uses the existing rollover calculation and is not a historical balance. ${undated?`${undated} approved request(s) without usable dates were excluded. `:""}${unmatched?`${formatCurrency(unmatched)} in approved items could not be matched to a budget/campus and is excluded from totals. `:""}Period spending uses final approval dates where available. This is budget tracking, not a reconciled accounting ledger.</p>
  </div>`;
}

function renderOwnersPanel() {
  state.currentView = "ownersPanel";
  if (!canUseOwnersPanel(state.session)) { renderHome(); return; }
  $app.innerHTML = pageShell(`
    <section class="card">
      <h2>Owners Panel</h2>
      <p class="helper">Owner-level budget setup and budget analytics.</p>
      <div class="nav-tabs">
        <button class="${state.ownerTab === "budgetCodes" ? "active" : ""}" data-owner-tab="budgetCodes">Budget Codes</button>
        <button class="${state.ownerTab === "analytics" ? "active" : ""}" data-owner-tab="analytics">Budget Analytics</button>
      </div>
      ${state.ownerTab === "budgetCodes" ? renderBudgetCodesManager() : ""}
      ${state.ownerTab === "analytics" ? renderBudgetAnalyticsPanel() : ""}
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}


function coreChampionMonthKey(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`; }
function coreChampionMonthLabel(key) { const [y,m]=String(key||coreChampionMonthKey()).split("-"); return new Date(Number(y), Number(m)-1, 1).toLocaleString("en-US", { month:"long", year:"numeric" }); }
async function loadCoreChampionRounds(){
  try { const snap = await getDocs(collection(db,"coreChampionRounds")); state.coreChampionRounds = snap.docs.map(d=>({ id:d.id, ...d.data() })).sort((a,b)=>String(b.monthKey||b.id).localeCompare(String(a.monthKey||a.id))); }
  catch(err){ state.coreChampionRounds = []; }
}
function getCoreRound(monthKey = coreChampionMonthKey()){ return state.coreChampionRounds.find(r => (r.monthKey || r.id) === monthKey) || null; }
function getCorePastWinnerIds(){ return new Set((state.coreChampionRounds||[]).map(r=>r.winnerUid).filter(Boolean)); }
function isCoreChampionManager(user=state.session){ return hasToolPermission(user,"coreChampion","manage") || hasFullDevAccess(user) || String(user?.teamPosition||"").toLowerCase().includes("doso"); }
function isCoreDefaultEligibleUser(user){
  const roles = getUserRoleKeys(user);
  const position = String(user?.teamPosition || user?.position || "").toLowerCase();
  if (roles.some(r => ["owner", "admin", "systemadmin", "system-admin", "system_admin", "dev", "leader", "lead"].includes(r))) return false;
  if (/owner|director|doso|leader|admin|campus cares/.test(position)) return false;
  if (roles.some(r => ["teacher", "mentor"].includes(r))) return true;
  if (/teacher|mentor/.test(position)) return true;
  return true;
}
function isCoreEffectivelyEligible(user){
  if (!user || user.active === false) return false;
  if (getCorePastWinnerIds().has(user.uid)) return false;
  if (typeof user.coreChampionIneligible === "boolean") return !user.coreChampionIneligible;
  return isCoreDefaultEligibleUser(user);
}
function isCoreEligibleUser(user){ return isCoreEffectivelyEligible(user); }
function getCoreEligibleUsers(){ return (state.users||[]).filter(isCoreEligibleUser).sort(byName); }
function getCoreNominationChoices(){
  const me = state.session?.uid || "";
  return getCoreEligibleUsers().filter(u => u.uid !== me);
}
function getCoreUser(uid){ return (state.users||[]).find(u=>u.uid===uid) || (state.roster||[]).find(u=>u.uid===uid) || null; }
function renderCorePersonFace(user, className="core-person-face"){
  const initial = escapeHtml((getUserUsedName(user) || "?").slice(0,1).toUpperCase());
  return user?.profileImageData ? `<img class="${className}" src="${user.profileImageData}" alt="" />` : `<span class="${className}">${initial}</span>`;
}
function renderCorePersonButton(user, attrs=""){
  return `<button class="core-person-choice" type="button" ${attrs}>${renderCorePersonFace(user)}<span><strong>${escapeHtml(getUserUsedName(user))}</strong><small>${escapeHtml(user.teamPosition||user.position||"")}</small></span></button>`;
}
function coreNominationFor(round, uid){ return (round?.nominations||[]).find(n=>n.candidateUid===uid); }
function coreVotesFor(round, uid){ return (round?.votes||[]).filter(v=>v.candidateUid===uid); }
function coreUniqueNominations(round){
  const seen = new Set();
  return (round?.nominations||[]).filter(n => {
    if (!n?.candidateUid || seen.has(n.candidateUid)) return false;
    seen.add(n.candidateUid);
    return true;
  });
}
function coreUserHasNominated(round, uid=state.session?.uid){
  if (!uid) return false;
  if ((round?.nominationLocks||[]).some(n=>n.nominatorUid===uid)) return true;
  return (round?.nominations||[]).some(n=>n.nominatorUid===uid);
}
function coreUserVotedFor(round, candidateUid, voterUid=state.session?.uid){ return (round?.votes||[]).some(v=>v.candidateUid===candidateUid && v.voterUid===voterUid); }

function coreAutoDueToday(settings = state.appSettings || {}, date = new Date()) {
  if (settings.coreChampionScheduleType === "day") return date.getDate() === Number(settings.coreChampionScheduleDay || 20);
  if (settings.coreChampionScheduleType === "weekday") {
    const map = { SU:0, MO:1, TU:2, WE:3, TH:4, FR:5, SA:6 };
    const want = map[settings.coreChampionScheduleWeekday || "MO"];
    if (date.getDay() !== want) return false;
    const ordinal = settings.coreChampionScheduleOrdinal || "last";
    const day = date.getDate();
    if (ordinal === "first") return day <= 7;
    if (ordinal === "second") return day >= 8 && day <= 14;
    if (ordinal === "third") return day >= 15 && day <= 21;
    if (ordinal === "fourth") return day >= 22 && day <= 28;
    const nextWeek = new Date(date); nextWeek.setDate(day + 7);
    return nextWeek.getMonth() !== date.getMonth();
  }
  return false;
}
async function applyCoreChampionAutoOpenIfDue(){
  const monthKey = coreChampionMonthKey();
  if (!isCoreChampionManager(state.session)) return;
  if (getCoreRound(monthKey)) return;
  if (!coreAutoDueToday(state.appSettings || {})) return;
  await openCoreChampionRound(monthKey);
}

async function openCoreChampionRound(monthKey=coreChampionMonthKey()){
  const existing = getCoreRound(monthKey);
  await setDoc(doc(db,"coreChampionRounds",monthKey), {
    monthKey,
    status:"open",
    openedAt:serverTimestamp(),
    openedBy:state.session?.uid||"",
    resetAt: existing?.winnerUid ? serverTimestamp() : (existing?.resetAt || null),
    resetBy: existing?.winnerUid ? (state.session?.uid||"") : (existing?.resetBy || ""),
    nominations:[],
    nominationLocks:[],
    votes:[],
    updatedAt:serverTimestamp()
  });
  await loadCoreChampionRounds(); showToast(existing?.winnerUid ? "Month reset and voting reopened." : "Voting opened.");
}
async function closeCoreChampionRound(monthKey=coreChampionMonthKey()){
  await setDoc(doc(db,"coreChampionRounds",monthKey), { status:"closed", updatedAt:serverTimestamp() }, { merge:true });
  await loadCoreChampionRounds(); showToast("Voting closed.");
}
async function saveCoreChampionSettings(form){
  const type = form.scheduleType?.value || "manual";
  const settings = { ...(state.appSettings||{}), coreChampionScheduleType: type };
  if (type === "day") {
    settings.coreChampionScheduleDay = Math.max(1, Math.min(31, Number(form.scheduleDay?.value || 20)));
    delete settings.coreChampionScheduleWeekday;
    delete settings.coreChampionScheduleOrdinal;
  } else if (type === "weekday") {
    settings.coreChampionScheduleWeekday = form.scheduleWeekday?.value || "MO";
    settings.coreChampionScheduleOrdinal = form.scheduleOrdinal?.value || "last";
    delete settings.coreChampionScheduleDay;
  } else {
    delete settings.coreChampionScheduleDay;
    delete settings.coreChampionScheduleWeekday;
    delete settings.coreChampionScheduleOrdinal;
  }
  await setDoc(doc(db,"appSettings","main"), settings, { merge:true });
  state.appSettings = settings;
  showToast("Champion settings saved.");
  renderLeadership();
}
async function toggleCoreEligible(uid, checked){ await updateDoc(doc(db,"users",uid), { coreChampionIneligible: !checked, updatedAt:serverTimestamp() }); await refreshAdminData(); showToast("Eligibility updated."); renderLeadership(); }
async function setCoreWinner(monthKey, uid){ await setDoc(doc(db,"coreChampionRounds",monthKey), { winnerUid: uid, status:"closed", decidedAt:serverTimestamp(), decidedBy:state.session?.uid||"", updatedAt:serverTimestamp() }, { merge:true }); await loadCoreChampionRounds(); showToast("Winner saved."); renderLeadership(); }
async function submitCoreNomination(form){
  const monthKey = form.monthKey.value, candidateUid = form.candidateUid.value, reason = form.reason.value.trim();
  const round = getCoreRound(monthKey); if (!round || round.status !== "open") throw new Error("Voting is not open.");
  if (candidateUid === state.session?.uid) throw new Error("You cannot nominate yourself.");
  if (coreUserHasNominated(round)) throw new Error("You already nominated someone this month.");
  const createdAt = new Date().toISOString();
  const nomineeAlreadyExists = !!coreNominationFor(round, candidateUid);
  const nominations = nomineeAlreadyExists ? coreUniqueNominations(round) : [...coreUniqueNominations(round), { candidateUid, nominatorUid: state.session.uid, reason, createdAt }];
  const nominationLocks = [...(round.nominationLocks||[]), { candidateUid, nominatorUid: state.session.uid, reason, createdAt }];
  const votes = coreUserVotedFor(round, candidateUid) ? (round.votes||[]) : [...(round.votes||[]), { candidateUid, voterUid: state.session.uid, reason, createdAt, fromNomination:true }];
  await setDoc(doc(db,"coreChampionRounds",monthKey), { nominations, nominationLocks, votes, updatedAt:serverTimestamp() }, { merge:true }); await loadCoreChampionRounds(); state.modal={type:"coreVoteRound", monthKey}; showToast(nomineeAlreadyExists ? "This person was already nominated, so your nomination was added as your vote." : "Nomination locked in and counted as your vote."); renderCoreChampionTool();
}
async function submitCoreVote(form){
  const monthKey = form.monthKey.value, candidateUid = form.candidateUid.value, reason = form.reason.value.trim();
  const round = getCoreRound(monthKey); if (!round || round.status !== "open") throw new Error("Voting is not open.");
  if (coreUserVotedFor(round,candidateUid)) throw new Error("You already voted for this nominee.");
  const votes = [...(round.votes||[]), { candidateUid, voterUid: state.session.uid, reason, createdAt: new Date().toISOString() }];
  await setDoc(doc(db,"coreChampionRounds",monthKey), { votes, updatedAt:serverTimestamp() }, { merge:true }); await loadCoreChampionRounds(); state.modal=null; showToast("Vote saved."); renderCoreChampionTool();
}
function renderCoreChampionTool(){
  state.currentView="coreChampion";
  const months = Array.from({length:12},(_,i)=>`${new Date().getFullYear()}-${String(i+1).padStart(2,"0")}`);
  $app.innerHTML = pageShell(`<section class="card core-champion-hero"><p class="eyebrow">OVA CORE Counts</p><h2>Core Count Champion</h2><p class="helper">Celebrate team members who show kindness, teamwork, ownership, and commitment.</p></section>
  <section class="core-month-grid">${months.map(key=>{ const r=getCoreRound(key); const winner=getCoreUser(r?.winnerUid); const open=r?.status==="open"; const hasNominated=coreUserHasNominated(r); const manager=isCoreChampionManager(state.session); return `<div class="card core-month-card ${open?'is-open':''}"><h3>${coreChampionMonthLabel(key)}</h3>${winner?`<p class="core-winner">🏆 ${escapeHtml(getUserUsedName(winner))}</p>`:`<p class="helper">No winner yet.</p>`}${open?`<button type="button" data-core-open-vote="${key}">${hasNominated?'See Nominees!':'Nominate!'}</button>`:""}${r && manager?`<small>${(r.votes||[]).length} vote${(r.votes||[]).length===1?'':'s'}</small>`:""}</div>`}).join("")}</section>${state.modal?renderModal():""}${state.toast?`<div class="toast">${state.toast}</div>`:""}`);
}
function renderCoreVoteRoundModal(monthKey){
  const round = getCoreRound(monthKey);
  if (!round || round.status !== "open") return `<div class="modal-backdrop"><div class="modal card"><h2>Voting is closed</h2><button type="button" class="secondary" data-close-modal>Close</button></div></div>`;
  const nominations = coreUniqueNominations(round);
  const hasNominated = coreUserHasNominated(round);
  return `<div class="modal-backdrop"><div class="modal card wide-modal core-vote-modal"><div class="tool-heading-row"><div><p class="eyebrow">${escapeHtml(coreChampionMonthLabel(monthKey))}</p><h2>${hasNominated?'See Nominees':'Nominate Core Count Champion'}</h2></div><button type="button" class="secondary small" data-close-modal>Close</button></div>${!hasNominated?`<p class="helper">Choose one person to nominate. If they were already nominated, your nomination will be counted as your vote instead of creating a duplicate. You cannot nominate yourself.</p><div class="core-person-grid">${getCoreNominationChoices().map(u=>renderCorePersonButton(u,`data-core-nominate="${u.uid}" data-core-month="${monthKey}"`)).join("") || `<div class="empty">No eligible team members are available right now.</div>`}</div>`:`<p class="helper">Your nomination is in. You can support any additional nominee below.</p><div class="core-nominee-list core-nominee-grid">${nominations.map(n=>{ const u=getCoreUser(n.candidateUid); const voted=coreUserVotedFor(round,n.candidateUid); return `<div class="core-nominee-card core-nominee-person-card"><div class="core-nominee-head">${renderCorePersonFace(u)}<span><strong>${escapeHtml(getUserUsedName(u)||"Team Member")}</strong><small>${escapeHtml(u?.teamPosition||"")}</small></span></div>${voted?`<span class="pill">✓ Supported</span>`:`<button type="button" data-core-vote="${n.candidateUid}" data-core-month="${monthKey}">Support + Reason</button>`}</div>`}).join("") || `<div class="empty">No nominees yet.</div>`}</div>`}</div></div>`;
}
function renderCoreScheduleSettings(settings = {}) {
  const type = settings.coreChampionScheduleType || "manual";
  const ordinal = settings.coreChampionScheduleOrdinal || "last";
  const weekday = settings.coreChampionScheduleWeekday || "MO";
  const day = settings.coreChampionScheduleDay || 20;
  const option = (value, label, desc, inner = "") => `<label class="core-schedule-option ${type===value?'selected':''}"><span class="core-schedule-choice"><input type="radio" name="scheduleType" value="${value}" data-core-schedule-type ${type===value?'checked':''} /><span><strong>${label}</strong><small>${desc}</small></span></span>${type===value && inner ? `<div class="core-schedule-fields">${inner}</div>` : ""}</label>`;
  return `<div class="core-schedule-options">
    ${option("manual", "Manual only", "DOSO opens voting when ready.")}
    ${option("day", "Same date every month", "Example: the 20th of every month.", `<label>Day of month <input type="number" min="1" max="31" name="scheduleDay" value="${day}" /></label>`)}
    ${option("weekday", "Weekday pattern", "Example: last Monday of every month.", `<div class="grid two"><label>Which one <select name="scheduleOrdinal"><option value="first" ${ordinal==='first'?'selected':''}>First</option><option value="second" ${ordinal==='second'?'selected':''}>Second</option><option value="third" ${ordinal==='third'?'selected':''}>Third</option><option value="fourth" ${ordinal==='fourth'?'selected':''}>Fourth</option><option value="last" ${ordinal==='last'?'selected':''}>Last</option></select></label><label>Weekday <select name="scheduleWeekday"><option value="MO" ${weekday==='MO'?'selected':''}>Monday</option><option value="TU" ${weekday==='TU'?'selected':''}>Tuesday</option><option value="WE" ${weekday==='WE'?'selected':''}>Wednesday</option><option value="TH" ${weekday==='TH'?'selected':''}>Thursday</option><option value="FR" ${weekday==='FR'?'selected':''}>Friday</option></select></label></div>`)}
  </div>`;
}
function renderCoreChampionLeadershipTab(){
  const monthKey = coreChampionMonthKey(); const current=getCoreRound(monthKey); const settings=state.appSettings||{};
  return `<div class="core-admin-panel"><div class="card slim-card"><h3>Core Count Champion Controls</h3><p class="helper">Open monthly voting, choose winners, and mark people ineligible.</p></div>
  <form id="coreChampionSettingsForm" class="card core-settings-card"><h4>Auto preference</h4><p class="helper">Pick one auto-opening rule, or leave voting manual.</p>${renderCoreScheduleSettings(settings)}<div class="actions"><button>Save Preference</button><button type="button" data-core-open-round="${monthKey}">${current?.status==='open'?'Voting Open':current?.winnerUid?'Reset + Reopen Month':'Open This Month'}</button>${current?.status==='open'?`<button type="button" class="secondary" data-core-close-round="${monthKey}">Close Voting</button>`:""}</div></form>
  <div class="card"><h4>Current Month</h4>${current?renderCoreRoundAdmin(current):`<p class="helper">No round opened for ${coreChampionMonthLabel(monthKey)} yet.</p>`}</div>
  <div class="card"><h4>Eligibility</h4><p class="helper">Checked means eligible. Leaders and owners start unchecked by default; teachers and mentors start checked by default. Past winners stay locked out.</p><div class="name-grid admin-name-grid">${(state.users||[]).map(u=>{ const past=getCorePastWinnerIds().has(u.uid); const eligible=isCoreEffectivelyEligible(u); return `<label class="core-eligibility-row ${past?'is-disabled':''}"><input type="checkbox" data-core-eligible="${u.uid}" ${eligible?'checked':''} ${past?'disabled':''} /> <span><strong>${escapeHtml(getUserUsedName(u))}</strong><small>${escapeHtml(u.teamPosition||'No position')}${past?' · Past winner':''}</small></span></label>` }).join("")}</div></div></div>`;
}
function renderCoreRoundAdmin(round){
  const candidateIds = Array.from(new Set([...(round.nominations||[]).map(n=>n.candidateUid), ...(round.votes||[]).map(v=>v.candidateUid)]));
  return `<div class="core-nominee-list">${candidateIds.map(uid=>{ const u=getCoreUser(uid); const nom=coreNominationFor(round,uid); const votes=coreVotesFor(round,uid); return `<div class="core-nominee-card"><strong>${escapeHtml(getUserUsedName(u)||'Team Member')}</strong><p>${escapeHtml(nom?.reason||'')}</p><small>${votes.length} vote${votes.length===1?'':'s'}</small><button type="button" data-core-set-winner="${uid}" data-core-month="${round.monthKey}">${round.winnerUid===uid?'✓ Winner':'Set Winner'}</button></div>`}).join("") || `<div class="empty">No nominations yet.</div>`}</div>`;
}

function renderLeadership() {
  state.currentView = "leadership";
  if (restrictedPilot() || !canUseLeadership(state.session)) {
    renderHome();
    return;
  }

  $app.innerHTML = pageShell(`
    <section class="card">
      <h2>Leadership Panel</h2>
      <p class="helper">School-level management tools for leaders.</p>

      <div class="nav-tabs">
        <button class="${state.leadershipTab === "users" ? "active" : ""}" data-leadership-tab="users">Users</button>
        <button class="${state.leadershipTab === "enrollment" ? "active" : ""}" data-leadership-tab="enrollment">Campus Enrollment</button>
        <button class="${state.leadershipTab === "importantDates" ? "active" : ""}" data-leadership-tab="importantDates">Important Dates</button>

        <button class="${state.leadershipTab === "certificates" ? "active" : ""}" data-leadership-tab="certificates">Certificates</button>
        <button class="${state.leadershipTab === "shareableLinks" ? "active" : ""}" data-leadership-tab="shareableLinks">Shareable Links</button>
        <button class="${state.leadershipTab === "coreChampion" ? "active" : ""}" data-leadership-tab="coreChampion">Core Champion</button>
      </div>

      ${state.leadershipTab === "users" ? `
        <div class="vv-users-portals">
          <section class="vv-users-card"><div class="vv-users-card-head"><span class="vv-users-card-icon">♧</span><div><h3>Family Members</h3><p class="helper">Family accounts and access</p></div></div>
            <p class="helper">Family account registration is not enabled yet. Family accounts will be managed separately from team members.</p>
            <span class="vv-users-coming">Coming in a future update</span>
          </section>
          <section class="vv-users-card"><div class="vv-users-card-head"><span class="vv-users-card-icon">♙</span><div><h3>Team Members</h3><p class="helper">Employee IDs, roles, and school assignments</p></div></div>
            ${leaderPilotEnabled?'<button type="button" data-action="systemAdmin">Manage leader invitations in System Admin</button>':'<button type="button" data-modal="addUser">+ Add Team Member</button>'}
            <div class="vv-users-list">${state.users.filter(u=>u.accountType!=='family').map(u=>`<button type="button" class="vv-users-row" data-edit-user="${u.uid}"><span><strong>${escapeHtml(u.firstName||'')} ${escapeHtml(u.lastName||'')}</strong><small>${escapeHtml(u.teamPosition||'Unassigned')} · ${escapeHtml(getPrimaryRole(u))}</small></span><span class="vv-users-id">${u.employeeId?'ID '+escapeHtml(u.employeeId):'ID needed'}</span></button>`).join('')||'<p class="empty">No team members yet.</p>'}</div>
          </section>
        </div>
      ` : ""}

      ${state.leadershipTab === "enrollment" ? (hasToolPermission(state.session, "campusEnrollment", "manage") ? renderCampusEnrollmentManager() : `<div class="card subtle-card"><h3>Campus Enrollment</h3><p class="helper">You do not have permission to edit campus enrollment. Ask an administrator to enable Campus Enrollment → Update campus enrollment for the DOSO position.</p></div>`) : ""}
      ${state.leadershipTab === "importantDates" ? renderImportantDatesLeadershipTab() : ""}

      ${state.leadershipTab === "certificates" ? renderCertificatesLeadershipTab() : ""}
      ${state.leadershipTab === "shareableLinks" ? renderShareableLinksLeadershipTab() : ""}
      ${state.leadershipTab === "coreChampion" ? renderCoreChampionLeadershipTab() : ""}
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}


function getShareablePositionsUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("share", "positions");
  if (state.selectedSchoolId) url.searchParams.set("school", state.selectedSchoolId);
  return url.toString();
}

function getShareableSignupUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("share", "signup");
  if (state.selectedSchoolId) url.searchParams.set("school", state.selectedSchoolId);
  return url.toString();
}

function renderPublicSignupPage(message = "", success = false) {
  state.currentView = "publicSignup";
  const schoolId = new URLSearchParams(window.location.search).get("school") || "";
  $app.innerHTML = `<main class="shell public-share-shell">
    <section class="card public-share-hero"><p class="eyebrow">Oak Village Academy</p><h1>Staff Sign Up</h1><p class="helper">Enter your name and choose a four-digit PIN. Your login is created automatically, just like accounts added by leadership.</p></section>
    <section class="card" style="max-width:560px;margin:1rem auto;">
      ${message ? `<p role="status" class="helper" style="color:${success ? 'inherit' : '#b42318'}">${escapeHtml(message)}</p>` : ""}
      ${success ? `<p><a href="${escapeHtml(window.location.origin + window.location.pathname)}">Return to Village Vibes login</a></p>` : `<form id="publicSignupForm" class="stack">
        <div class="grid two"><label>First name<input name="firstName" required maxlength="80" autocomplete="given-name" /></label><label>Last name<input name="lastName" required maxlength="80" autocomplete="family-name" /></label></div>
        <label>Choose a 4-digit PIN<input type="password" name="pin" required minlength="4" maxlength="4" pattern="[0-9]{4}" inputmode="numeric" autocomplete="new-password" /></label>
        <label>Confirm PIN<input type="password" name="confirmPin" required minlength="4" maxlength="4" pattern="[0-9]{4}" inputmode="numeric" autocomplete="new-password" /></label>
        <input type="hidden" name="schoolId" value="${escapeHtml(schoolId)}" />
        <button type="submit">Create Account</button>
      </form>`}
    </section></main>`;
}

async function submitPublicSignup(form) {
  const firstName = form.firstName.value.trim();
  const lastName = form.lastName.value.trim();
  const pin = form.pin.value.trim();
  if (!firstName || !lastName) throw new Error("Please enter your first and last name.");
  if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be exactly four digits.");
  if (pin !== form.confirmPin.value.trim()) throw new Error("PINs do not match.");
  const schoolId = form.schoolId.value;
  const fakeEmail = generateFakeEmail(firstName, lastName);
  const secondaryAuth = getSecondaryAuth();
  const cred = await createUserWithEmailAndPassword(secondaryAuth, fakeEmail, DEFAULT_AUTH_PASSWORD);
  try {
    await setDoc(doc(db, "users", cred.user.uid), {
      firstName, lastName, displayName: `${firstName} ${lastName.slice(0, 1)}.`,
      usedName: `${firstName} ${lastName}`, profileImageData: "",
      educationList: [], education: "", earlyEducationStart: "", whyEarlyEducation: "",
      birthday: "", leaderSummary: "", whatILike: {},
      fakeEmail, pin, teamPosition: "Unassigned", role: "teacher", roles: ["teacher"], roleKeys: ["teacher"],
      pinResetRequired: false, onboardingRequired: true,
      schoolIds: schoolId ? [schoolId] : [], defaultCampusCareBuildingId: "", defaultCampusCareSublocation: "",
      active: true, passwordRequired: false, passwordSet: false,
      homeLayout: [], hiddenToolIds: [], notificationSettings: { inApp: true, push: false },
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
  } catch (err) {
    try { await deleteUser(cred.user); } catch (cleanupError) { console.warn("Could not clean up incomplete signup", cleanupError); }
    throw err;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
  renderPublicSignupPage("Account created! Return to Village Vibes, select your name, and enter your four-digit PIN to sign in.", true);
}

function renderShareableLinksLeadershipTab() {
  const positionUrl = getShareablePositionsUrl();
  const signupUrl = getShareableSignupUrl();
  return `<div class="share-links-panel">
    <div class="card slim-card">
      <h3>Shareable Links</h3>
      <p class="helper">Links here are made for people outside of the tool. Copy these links to share with staff and families.</p>
    </div>
    <div class="share-link-card card">
      <div><strong>Teacher Positions + What I Like Pages</strong><p class="helper">Parents can pick a classroom/position, choose a teacher, and see their What I Like page.</p></div>
      <input readonly value="${escapeHtml(positionUrl)}" onclick="this.select()" />
      <button type="button" data-copy-share-link="${escapeHtml(positionUrl)}">Copy Link</button>
    </div>
    <div class="share-link-card card">
      <div><strong>Staff Sign Up</strong><p class="helper">Send this link to staff to create their own account. New accounts receive teacher permissions until promoted by an administrator.</p></div>
      <input readonly value="${escapeHtml(signupUrl)}" onclick="this.select()" />
      <button type="button" data-copy-share-link="${escapeHtml(signupUrl)}">Copy Link</button>
    </div>
  </div>`;
}

async function renderPublicSharePage(view) {
  const params = new URLSearchParams(window.location.search);
  const schoolId = params.get("school") || state.selectedSchoolId || "";
  await loadSchools();
  await loadPositions();
  let users = [];
  try {
    const q = schoolId ? query(collection(db, "users"), where("schoolIds", "array-contains", schoolId)) : collection(db, "users");
    const snap = await getDocs(q);
    users = snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => u.active !== false).sort(byName);
  } catch (err) { users = []; }
  const school = state.schools.find(s => s.id === schoolId);
  state.publicShareUsers = users;
  const grouped = state.positions.map(pos => ({ position: pos.name, people: users.filter(u => u.teamPosition === pos.name) })).filter(g => g.people.length);
  const loose = users.filter(u => !u.teamPosition || !state.positions.some(p => p.name === u.teamPosition));
  if (loose.length) grouped.push({ position: "Other Team Members", people: loose });
  const count=users.length;
  const avatar=u=>u.profileImageData?`<img src="${escapeHtml(u.profileImageData)}" alt="" loading="lazy" />`:`<span class="ova-share-initial">${escapeHtml((getUserUsedName(u)||"?").slice(0,1))}</span>`;
  $app.innerHTML = `<main class="ova-parent-share">
    <div class="ova-share-container">
      <header class="ova-share-header"><div class="ova-share-brand"><span class="ova-share-brand-mark" aria-hidden="true">✿</span><span><strong>Oak Village Academy</strong><small>A little more about our team</small></span></div><span class="ova-share-header-tag">Made for our families <span aria-hidden="true">♥</span></span></header>
      <section class="ova-share-welcome" aria-labelledby="ova-share-title"><div class="ova-share-welcome-copy"><span class="ova-share-kicker">GET TO KNOW OUR TEAM</span><h1 id="ova-share-title">The people who make our village <em>special.</em></h1><p>Every teacher brings something wonderful to our community. Discover a few of their favorite things and get to know the people who care for your little ones.</p><div class="ova-share-campus"><span aria-hidden="true">⌂</span>${escapeHtml(school?.name || "Oak Village Academy")}</div></div><div class="ova-share-welcome-art" aria-hidden="true"><span class="ova-art-heart">♥</span><span class="ova-art-sun">☀</span><span class="ova-art-flower">✿</span><span class="ova-art-spark">✦</span></div></section>
      <section class="ova-share-directory" aria-labelledby="ova-share-directory-title"><div class="ova-share-section-heading"><div><span class="ova-share-kicker">OUR VILLAGE</span><h2 id="ova-share-directory-title">Meet the team</h2><p>Choose a classroom or team to meet the people behind the smiles.</p></div><span class="ova-share-count">${count} team member${count===1?"":"s"}</span></div>
      <div class="ova-share-positions">${grouped.length?grouped.map(g=>`<details class="ova-share-position" data-public-position-card><summary><span class="ova-share-position-icon" aria-hidden="true">✿</span><span class="ova-share-position-text"><strong>${escapeHtml(g.position)}</strong><small>${g.people.length} team member${g.people.length===1?"":"s"}</small></span><span class="ova-share-chevron" aria-hidden="true">⌄</span></summary><div class="ova-share-people">${g.people.map(u=>`<button type="button" class="ova-share-person" data-public-person="${escapeHtml(u.uid)}">${avatar(u)}<span class="ova-share-person-text"><strong>${escapeHtml(getUserUsedName(u))}</strong><small>${escapeHtml(u.teamPosition||"OVA Team Member")}</small></span><span class="ova-share-person-action">Favorites <span aria-hidden="true">›</span></span></button>`).join("")}</div></details>`).join(""):`<div class="ova-share-empty">Our team profiles are coming soon. Please check back!</div>`}</div></section>
      <footer class="ova-share-footer"><span aria-hidden="true">♥</span><p>It takes a village. We're so glad you're part of ours.</p><small>Oak Village Academy</small></footer>
    </div>${state.modal?renderModal():""}
  </main>`;
}

function importantDateMonthKey(item) {
  const d = new Date(`${item?.date || ""}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "undated";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function importantDateMonthLabel(key) {
  if (key === "undated") return "No Date";
  const [year, month] = key.split("-");
  const d = new Date(Number(year), Number(month) - 1, 1, 12, 0, 0);
  return d.toLocaleString("en-US", { month: "long", year: "numeric" });
}

function renderImportantDateEditForm(item) {
  const locked = !!item.autoBirthday;
  if (locked) return `<span class="helper">From profile</span>`;
  if (state.editingImportantDateId !== item.id) {
    return `<div class="row-actions"><button type="button" class="secondary small" data-edit-important-date="${item.id}">Edit</button><button type="button" class="secondary small" data-delete-important-date="${item.id}">Delete</button></div>`;
  }
  return `
    <form id="importantDateEditForm" class="important-date-edit-form" data-important-date-id="${item.id}">
      <label>Date<input type="date" name="date" value="${escapeHtml(item.date || "")}" required /></label>
      <label>End Date <small>(optional)</small><input type="date" name="endDate" value="${escapeHtml(item.endDate || "")}" /></label>
      <label>Display Date <small>(optional)</small><input name="dateLabel" value="${escapeHtml(item.dateLabel || "")}" placeholder="June 18th or Nov. 26–27" /></label>
      <label>Description<input name="description" value="${escapeHtml(item.description || "")}" required /></label>
      <label>Extra Info<textarea name="details" placeholder="Times, school-only notes, etc.">${escapeHtml(item.details || "")}</textarea></label>
      <label class="check-row"><input type="checkbox" name="includeInVillageVoice" ${item.includeInVillageVoice ? "checked" : ""} /> Include in Village Voice</label>
      <div class="row-actions"><button type="submit">Save</button><button type="button" class="secondary" data-cancel-important-date-edit>Cancel</button></div>
    </form>`;
}

function renderImportantDatesLeadershipTab() {
  const items = getAllImportantDateItems();
  const groups = items.reduce((acc, item) => {
    const key = importantDateMonthKey(item);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
  const sortedKeys = Object.keys(groups).sort();
  const currentKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  return `
    <div class="leadership-data-grid important-dates-layout">
      <form id="importantDateForm" class="mini-form card subtle-card important-date-add-card">
        <h3>Add Important Date</h3>
        ${schoolContextField()}
        <label>Date<input type="date" name="date" required /></label>
        <label>Description<input name="description" placeholder="Pajama Day, Closed for Holiday, Family Night..." required /></label>
        <label class="check-row"><input type="checkbox" name="includeInVillageVoice" /> Include in Village Voice</label>
        <button type="submit">Add Date</button>
        <div class="import-inside-card">
          <h4>Import Important Dates</h4>
          <p class="helper">Upload the converted family calendar JSON to import and save all dates automatically.</p>
          <label>Upload Family Calendar Import File<input type="file" accept="application/json,.json" data-important-dates-import /></label>
        </div>
      </form>
      <div class="card subtle-card important-date-groups-card">
        <h3>Saved Dates</h3>
        <p class="helper">Imported calendar dates can be edited here. Dates pulled from other parts of the tool, like profile birthdays, stay locked.</p>
        <div class="important-date-month-groups">
          ${sortedKeys.length ? sortedKeys.map(key => `
            <details class="important-date-month" ${key === currentKey ? "open" : ""}>
              <summary><strong>${escapeHtml(importantDateMonthLabel(key))}</strong><span>${groups[key].length} date${groups[key].length === 1 ? "" : "s"}</span></summary>
              <div class="simple-list">
                ${groups[key].map(item => `
                  <div class="simple-list-row important-date-row ${state.editingImportantDateId === item.id ? "editing" : ""}">
                    <span><strong>${escapeHtml(importantDateDisplayDate(item))}</strong><small>${escapeHtml(item.description || "")}${item.details ? ` · ${escapeHtml(item.details)}` : ""}${item.autoBirthday ? " · Auto birthday" : ""}${item.includeInVillageVoice ? " · Village Voice" : ""}${item.importedFrom ? ` · Imported` : ""}</small></span>
                    ${renderImportantDateEditForm(item)}
                  </div>
                `).join("")}
              </div>
            </details>
          `).join("") : `<div class="empty">No important dates added yet.</div>`}
        </div>
      </div>
    </div>`;
}



function renderLetterlandSpritePreview(sheet, rows, cols, tile, meta = getLetterlandSpriteMetaFromSettings()) {
  if (!sheet || !tile) return "";
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  const crop = getLetterlandTileCrop(meta, r, c, tile);
  const ratio = Math.max(.2, Math.min(5, crop.sw / crop.sh));
  if (meta?.width && meta?.height) {
    return `<svg class="letterland-sprite-thumb" viewBox="${crop.sx} ${crop.sy} ${crop.sw} ${crop.sh}" style="aspect-ratio:${ratio};" aria-hidden="true"><image href="${escapeHtml(sheet)}" x="0" y="0" width="${crop.sheetW}" height="${crop.sheetH}" preserveAspectRatio="none"></image></svg>`;
  }
  const index = Math.max(0, Number(tile) - 1);
  const x = index % c;
  const y = Math.floor(index / c);
  return `<span class="letterland-sprite-thumb" style="background-image:url('${sheet}');background-size:${c * 100}% ${r * 100}%;background-position:${c === 1 ? 0 : (x * 100 / (c - 1))}% ${r === 1 ? 0 : (y * 100 / (r - 1))}%;"></span>`;
}

function renderLetterlandSpriteOptions(sheet, rows, cols, pickerWeek = "", meta = getLetterlandSpriteMetaFromSettings()) {
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  const total = Math.min(160, r * c);
  if (!sheet) return `<p class="helper">Upload a sprite sheet first. Once loaded, click “Choose Letterland Image” on any week to pick a character visually.</p>`;
  return `<div class="letterland-sprite-palette ${pickerWeek ? "picker-mode" : ""}">${Array.from({length: total}, (_, idx) => {
    const tile = idx + 1;
    return `<button type="button" class="letterland-sprite-option" data-pick-letterland-tile="${tile}" ${pickerWeek ? `data-picker-week="${pickerWeek}"` : ""} title="Tile ${tile}">${renderLetterlandSpritePreview(sheet, r, c, tile, meta)}<small>${tile}</small></button>`;
  }).join("")}</div>`;
}

function renderLetterlandSpriteLoadedPanel(sheet, rows, cols) {
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  if (!sheet) {
    return `<div class="letterland-sheet-status empty" data-letterland-sheet-status><strong>No sprite sheet loaded yet.</strong><span>Upload one sheet, then choose characters by clicking each week.</span></div>`;
  }
  return `<div class="letterland-sheet-status" data-letterland-sheet-status>
    <button type="button" class="letterland-sheet-thumb-button" data-open-letterland-sheet-preview title="Preview sprite sheet and cells"><img src="${sheet}" alt="Loaded Letterland sprite sheet" /></button>
    <div><strong>Sprite sheet loaded</strong><span>${c} columns × ${r} rows</span><small>${String(getLetterlandSpriteSheetRefFromForm()).startsWith(LETTERLAND_SPRITE_FIRESTORE_PREFIX) ? "Full-res sheet synced across computers." : (String(getLetterlandSpriteSheetRefFromForm()).startsWith(LETTERLAND_SPRITE_LOCAL_PREFIX) ? "Full-res sheet stored locally to avoid Firebase size limit." : "")}</small><button type="button" class="secondary small" data-open-letterland-sheet-preview>Preview / adjust cells</button> <button type="button" class="secondary small danger" data-remove-letterland-sheet>Remove sprite sheet</button></div>
  </div>`;
}

function getWeeklyThemesForm() {
  return document.querySelector("#weeklyThemesForm");
}

function getLetterlandSpriteSheetFromForm(form) {
  const ref = getLetterlandSpriteSheetRefFromForm(form);
  return resolveLetterlandSpriteSheet(ref) || window.__vvLetterlandSpriteSheet || "";
}

function setLetterlandSpriteSheetOnForm(form, value) {
  const realForm = form || getWeeklyThemesForm();
  const field = realForm?.querySelector('[name="letterlandSpriteSheet"]');
  const resolved = resolveLetterlandSpriteSheet(value) || value || "";
  const storedValue = value || "";
  if (field) field.value = storedValue || "";
  window.__vvLetterlandSpriteSheet = resolved || "";
}


function syncLetterlandSpriteSheetToState(form, clearWeekImages = false) {
  const realForm = form || getWeeklyThemesForm();
  const current = state.weeklyThemes.find(t => t.id === "current");
  if (!current || !realForm) return;
  current.letterlandSpriteSheet = getLetterlandSpriteSheetRefFromForm(realForm);
  current.letterlandSpriteRows = realForm.querySelector('[name="letterlandSpriteRows"]')?.value || current.letterlandSpriteRows || "5";
  current.letterlandSpriteCols = realForm.querySelector('[name="letterlandSpriteCols"]')?.value || current.letterlandSpriteCols || "6";
  current.letterlandSpriteWidth = realForm.querySelector('[name="letterlandSpriteWidth"]')?.value || current.letterlandSpriteWidth || "";
  current.letterlandSpriteHeight = realForm.querySelector('[name="letterlandSpriteHeight"]')?.value || current.letterlandSpriteHeight || "";
  current.letterlandSpriteMarginX = realForm.querySelector('[name="letterlandSpriteMarginX"]')?.value || current.letterlandSpriteMarginX || "0";
  current.letterlandSpriteMarginY = realForm.querySelector('[name="letterlandSpriteMarginY"]')?.value || current.letterlandSpriteMarginY || "0";
  current.letterlandSpriteGapX = realForm.querySelector('[name="letterlandSpriteGapX"]')?.value || current.letterlandSpriteGapX || "0";
  current.letterlandSpriteGapY = realForm.querySelector('[name="letterlandSpriteGapY"]')?.value || current.letterlandSpriteGapY || "0";
  current.letterlandSpriteCellW = realForm.querySelector('[name="letterlandSpriteCellW"]')?.value || current.letterlandSpriteCellW || "";
  current.letterlandSpriteCellH = realForm.querySelector('[name="letterlandSpriteCellH"]')?.value || current.letterlandSpriteCellH || "";
  if (clearWeekImages) {
    current.letterImages = {};
    current.letterlandSpriteTiles = {};
    state.weeklyThemesDraftImages = {};
    state.weeklyThemesDraftTiles = {};
    realForm.querySelectorAll('[name^="letterImage_"]').forEach(input => { input.value = ""; });
    realForm.querySelectorAll('[name^="letterlandSpriteTile_"]').forEach(input => { input.value = ""; });
  }
}

function clearLetterlandWeekImage(form, week) {
  const realForm = form || getWeeklyThemesForm();
  const weekKey = String(week || "");
  if (!weekKey) return;
  state.weeklyThemesDraftImages = state.weeklyThemesDraftImages || {};
  state.weeklyThemesDraftTiles = state.weeklyThemesDraftTiles || {};
  delete state.weeklyThemesDraftImages[weekKey];
  delete state.weeklyThemesDraftTiles[weekKey];
  const current = state.weeklyThemes.find(t => t.id === "current");
  if (current) {
    current.letterImages = { ...(current.letterImages || {}) };
    current.letterlandSpriteTiles = { ...(current.letterlandSpriteTiles || {}) };
    delete current.letterImages[weekKey];
    delete current.letterlandSpriteTiles[weekKey];
  }
  realForm?.querySelectorAll(`[name="letterImage_${weekKey}"]`).forEach(input => { input.value = ""; });
  realForm?.querySelectorAll(`[name="letterlandSpriteTile_${weekKey}"]`).forEach(input => { input.value = ""; });
}

function getLetterlandGridFromForm(form) {
  const realForm = form || getWeeklyThemesForm();
  const rows = realForm?.querySelector('[name="letterlandSpriteRows"]')?.value || 1;
  const cols = realForm?.querySelector('[name="letterlandSpriteCols"]')?.value || 1;
  return { rows, cols };
}

function refreshLetterlandSpriteSheetStatus(form) {
  const realForm = form || getWeeklyThemesForm();
  if (!realForm) return;
  const sheet = getLetterlandSpriteSheetFromForm(realForm);
  const { rows, cols } = getLetterlandGridFromForm(realForm);
  const status = realForm.querySelector("[data-letterland-sheet-status]");
  if (status) status.outerHTML = renderLetterlandSpriteLoadedPanel(sheet, rows, cols);
}

async function applyLetterlandSpriteTileToWeek(form, week, tile) {
  const realForm = form || getWeeklyThemesForm();
  const sheet = getLetterlandSpriteSheetFromForm(realForm);
  const { rows, cols } = getLetterlandGridFromForm(realForm);
  if (!week) return;
  if (!sheet) throw new Error("Upload a Letterland sprite sheet first.");
  const weekKey = String(week);
  const tileValue = String(tile || "");

  // v109: Do NOT crop/compress the tile into a tiny saved image.
  // Save the selected tile number only, then render the crop from the original sprite sheet.
  state.weeklyThemesDraftImages = state.weeklyThemesDraftImages || {};
  state.weeklyThemesDraftTiles = state.weeklyThemesDraftTiles || {};
  delete state.weeklyThemesDraftImages[weekKey];
  state.weeklyThemesDraftTiles[weekKey] = tileValue;

  const current = state.weeklyThemes.find(t => t.id === "current");
  if (current) {
    current.letterImages = { ...(current.letterImages || {}) };
    current.letterlandSpriteTiles = { ...(current.letterlandSpriteTiles || {}), [weekKey]: tileValue };
    delete current.letterImages[weekKey];
  }

  document.querySelectorAll(`#weeklyThemesForm [name="letterImage_${weekKey}"]`).forEach(input => { input.value = ""; });
  document.querySelectorAll(`#weeklyThemesForm [name="letterlandSpriteTile_${weekKey}"]`).forEach(input => { input.value = tileValue; });

  const card = document.querySelector(`#weeklyThemesForm [data-open-letterland-picker="${weekKey}"]`)?.closest(".weekly-theme-card");
  if (card) {
    const row = card.querySelector(".letterland-sprite-week-row");
    if (row) {
      row.querySelectorAll(".weekly-letter-preview,.letterland-sprite-thumb,.helper,[data-clear-letterland-image]").forEach(el => el.remove());
      const button = row.querySelector(`[data-open-letterland-picker="${weekKey}"]`);
      button?.insertAdjacentHTML("afterend", `${renderLetterlandSpritePreview(sheet, rows, cols, tileValue, getLetterlandSpriteMetaFromForm(realForm))}<button type="button" class="secondary small" data-clear-letterland-image="${weekKey}">Remove image</button>`);
    }
  }
  showWeeklyThemesFloatingSave(realForm);
}


function renderLetterlandSpriteForVoice(sheet, rows, cols, tile, altText = "Letterland image", meta = getLetterlandSpriteMetaFromSettings()) {
  if (!sheet || !tile) return "";
  const crop = getLetterlandTileCrop(meta, rows, cols, tile);
  const ratio = Math.max(.2, Math.min(5, crop.sw / crop.sh));
  if (meta?.width && meta?.height) {
    return `<svg class="voice-letterland-sprite" role="img" aria-label="${escapeHtml(altText)}" viewBox="${crop.sx} ${crop.sy} ${crop.sw} ${crop.sh}" style="aspect-ratio:${ratio};"><image href="${escapeHtml(sheet)}" x="0" y="0" width="${crop.sheetW}" height="${crop.sheetH}" preserveAspectRatio="none"></image></svg>`;
  }
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  const index = Math.max(0, Number(tile) - 1);
  const x = index % c;
  const y = Math.floor(index / c);
  const posX = c === 1 ? 0 : (x * 100 / (c - 1));
  const posY = r === 1 ? 0 : (y * 100 / (r - 1));
  return `<span class="voice-letterland-sprite" role="img" aria-label="${escapeHtml(altText)}" style="background-image:url('${sheet}');background-size:${c * 100}% ${r * 100}%;background-position:${posX}% ${posY}%;"></span>`;
}

function cropLetterlandSpriteTile(sheetData, rows, cols, tile) {
  return new Promise((resolve, reject) => {
    if (!sheetData) return reject(new Error("Upload a Letterland sprite sheet first."));
    const img = new Image();
    img.onload = () => {
      const r = Math.max(1, Number(rows) || 1);
      const c = Math.max(1, Number(cols) || 1);
      const index = Math.max(0, Math.min((r * c) - 1, (Number(tile) || 1) - 1));
      const sx = Math.floor((index % c) * img.width / c);
      const sy = Math.floor(Math.floor(index / c) * img.height / r);
      const sw = Math.floor(img.width / c);
      const sh = Math.floor(img.height / r);
      const size = 360;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, size, size);
      const scale = Math.min(size / sw, size / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(img, sx, sy, sw, sh, (size - dw) / 2, (size - dh) / 2, dw, dh);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("That sprite sheet could not be read."));
    img.src = sheetData;
  });
}

function renderWeeklyThemesLeadershipTab() {
  const settings = getWeeklyThemeSettings();
  const themes = settings.themes || {};
  const dateRanges = settings.dateRanges || {};
  const labels = settings.labels || {};
  const weekOfMonths = settings.weekOfMonths || {};
  const letterlands = settings.letterlands || {};
  const seedlingsValues = settings.seedlingsValues || {};
  const ideasEvents = settings.ideasEvents || {};
  const spriteSheetRef = settings.letterlandSpriteSheet || "";
  const spriteSheet = resolveLetterlandSpriteSheet(spriteSheetRef);
  const spriteRows = settings.letterlandSpriteRows || 5;
  const spriteCols = settings.letterlandSpriteCols || 6;
  const spriteTiles = settings.letterlandSpriteTiles || {};
  const spriteWidth = settings.letterlandSpriteWidth || "";
  const spriteHeight = settings.letterlandSpriteHeight || "";
  const spriteMarginX = settings.letterlandSpriteMarginX || "0";
  const spriteMarginY = settings.letterlandSpriteMarginY || "0";
  const spriteGapX = settings.letterlandSpriteGapX || "0";
  const spriteGapY = settings.letterlandSpriteGapY || "0";
  return `
    <form id="weeklyThemesForm" class="card subtle-card weekly-themes-form">
      <div class="section-head compact">
        <div><h3>Weekly Themes</h3><p class="helper">Upload the converted curriculum JSON to import and save the full year automatically, then add Letterland images as needed.</p></div>
        <button type="submit">Save Weekly Themes</button>
      </div>
      <div class="weekly-import-row">
        <label>Starting Date for Week 1<input type="date" name="startingDate" value="${escapeHtml(settings.startingDate || "")}" /></label>
        <label>Upload Curriculum Import File<input type="file" accept="application/json,.json" data-weekly-theme-import /></label>
      </div>
      <div class="letterland-sprite-card">
        <div>
          <h4>Letterland Sprite Sheet</h4>
          <p class="helper">Upload one sheet, confirm the row/column grid, then click “Choose Letterland Image” on each week.</p>
        </div>
        <input type="hidden" name="letterlandSpriteSheet" value="${escapeHtml(spriteSheetRef)}" />
        <div class="weekly-import-row compact">
          <label>Upload / Replace Sprite Sheet<input type="file" accept="image/*" data-letterland-sprite-sheet /></label>
          <label>Rows<input type="number" min="1" max="20" name="letterlandSpriteRows" value="${escapeHtml(spriteRows)}" data-letterland-grid-control /></label>
          <label>Columns<input type="number" min="1" max="20" name="letterlandSpriteCols" value="${escapeHtml(spriteCols)}" data-letterland-grid-control /></label>
          <input type="hidden" name="letterlandSpriteWidth" value="${escapeHtml(spriteWidth)}" />
          <input type="hidden" name="letterlandSpriteHeight" value="${escapeHtml(spriteHeight)}" />
          <input type="hidden" name="letterlandSpriteMarginX" value="${escapeHtml(spriteMarginX)}" />
          <input type="hidden" name="letterlandSpriteMarginY" value="${escapeHtml(spriteMarginY)}" />
          <input type="hidden" name="letterlandSpriteGapX" value="${escapeHtml(spriteGapX)}" />
          <input type="hidden" name="letterlandSpriteGapY" value="${escapeHtml(spriteGapY)}" />
          <input type="hidden" name="letterlandSpriteCellW" value="${escapeHtml(settings.letterlandSpriteCellW || "")}" />
          <input type="hidden" name="letterlandSpriteCellH" value="${escapeHtml(settings.letterlandSpriteCellH || "")}" />
        </div>
        <div class="letterland-bg-tools">
          <label>Remove background color<input type="color" value="#ffffff" data-letterland-bg-color /></label>
          <label>Tolerance<input type="range" min="0" max="90" value="28" data-letterland-bg-tolerance /></label>
          <button type="button" class="secondary small" data-letterland-remove-bg>Remove selected color</button>
        </div>
        ${renderLetterlandSpriteLoadedPanel(spriteSheet, spriteRows, spriteCols)}
      </div>
      <div class="weekly-theme-grid">
        ${Array.from({length:52},(_,idx)=>idx+1).map(week => {
          const date = addDaysToIsoDate(settings.startingDate || "", (week - 1) * 7);
          const letterImage = (state.weeklyThemesDraftImages || {})[String(week)] || (settings.letterImages || {})[String(week)] || "";
          const weekTitle = labels[String(week)] || `Week ${week}`;
          return `<div class="weekly-theme-card">
            <div class="weekly-theme-card-head"><strong>${escapeHtml(weekTitle)}</strong>${date ? `<small>${formatShortDate(date)}</small>` : ""}</div>
            <input type="hidden" name="label_${week}" value="${escapeHtml(labels[String(week)] || "")}" />
            <input type="hidden" name="weekOfMonth_${week}" value="${escapeHtml(weekOfMonths[String(week)] || "")}" />
            <label>Date range<input name="dateRange_${week}" value="${escapeHtml(dateRanges[String(week)] || "")}" placeholder="June 1st – June 5th" /></label>
            <label>Theme<input name="week_${week}" value="${escapeHtml(themes[String(week)] || "")}" placeholder="Theme for week ${week}" /></label>
            <label>Letterland<input name="letterland_${week}" value="${escapeHtml(letterlands[String(week)] || "")}" placeholder="Ww – Walter Walrus" /></label>
            <div class="letterland-sprite-week-row">
              <input type="hidden" name="letterlandSpriteTile_${week}" value="${escapeHtml((state.weeklyThemesDraftTiles || {})[String(week)] || spriteTiles[String(week)] || "")}" />
              <input type="hidden" name="letterImage_${week}" value="${letterImage}" />
              <button type="button" class="secondary small" data-open-letterland-picker="${week}">Choose Letterland Image</button>
              ${((state.weeklyThemesDraftTiles || {})[String(week)] || spriteTiles[String(week)]) ? renderLetterlandSpritePreview(spriteSheet, spriteRows, spriteCols, (state.weeklyThemesDraftTiles || {})[String(week)] || spriteTiles[String(week)] || "", { width: spriteWidth, height: spriteHeight, marginX: spriteMarginX, marginY: spriteMarginY, gapX: spriteGapX, gapY: spriteGapY }) : ""}
              ${letterImage ? `<img class="weekly-letter-preview" src="${letterImage}" alt="Letterland week ${week}" />` : (((state.weeklyThemesDraftTiles || {})[String(week)] || spriteTiles[String(week)]) ? "" : `<span class="helper">No image chosen yet.</span>`)}
              ${(letterImage || ((state.weeklyThemesDraftTiles || {})[String(week)] || spriteTiles[String(week)])) ? `<button type="button" class="secondary small" data-clear-letterland-image="${week}">Remove image</button>` : ""}
            </div>
            <label>Seedlings Value<input name="seedlingsValue_${week}" value="${escapeHtml(seedlingsValues[String(week)] || "")}" placeholder="Commitment" /></label>
            <label>Ideas / Events<textarea name="ideasEvents_${week}" rows="4" placeholder="Ideas, vocabulary, events...">${escapeHtml(ideasEvents[String(week)] || "")}</textarea></label>
          </div>`;
        }).join("")}
      </div>
    </form>`;
}

function renderCertificatesLeadershipTab() {
  return `
    <div class="leadership-data-grid">
      <form id="certificateForm" class="mini-form card subtle-card">
        <h3>Add Certificate</h3>
        <label>Certificate / Milestone Name<input name="name" placeholder="EDU 119, BSAC, SIDs, CPR..." required /></label>
        <button type="submit">Add Certificate</button>
      </form>
      <div class="card subtle-card">
        <h3>Saved Certificates</h3>
        <div class="simple-list">
          ${(state.certificates || []).length ? state.certificates.map(item => `
            <div class="simple-list-row">
              <span><strong>${escapeHtml(item.name || "")}</strong></span>
              <button type="button" class="secondary small" data-delete-certificate="${item.id}">Delete</button>
            </div>
          `).join("") : `<div class="empty">No certificates added yet.</div>`}
        </div>
      </div>
    </div>`;
}

function permissionToken(toolKey, permissionKey, roleId, kind, value = "") {
  return [toolKey, permissionKey, roleId, kind, encodeURIComponent(value)].join("||");
}

function parsePermissionToken(token) {
  const [toolKey, permissionKey, roleId, kind, value = ""] = String(token || "").split("||");
  return { toolKey, permissionKey, roleId, kind, value: decodeURIComponent(value) };
}

function permissionRoleOptions(toolKey, permissionKey) {
  return state.roles
    .filter(role => !getRolePermissionValue(role, toolKey, permissionKey).enabled)
    .map(role => `<option value="${role.id}">${role.name}</option>`)
    .join("");
}

function permissionPositionOptions(currentPositions) {
  const current = currentPositions || [];
  return state.positions
    .filter(position => !current.includes(position.name))
    .map(position => `<option value="${position.name}">${position.name}</option>`)
    .join("");
}

function renderPermissionsTab() {
  if (!state.roles.length) {
    return `<div class="empty">Add roles first, then come back here to assign tool permissions.</div>`;
  }

  return `
    <form id="permissionsForm" class="permissions-form">
      <div class="permission-editor permission-accordion-editor">
        <div class="permission-editor-head compact-permission-head">
          <div>
            <h3>Permissions</h3>
            <p class="helper">Open a tool, then add the roles or positions that should see each part.</p>
          </div>
          <button type="submit">Save Permissions</button>
        </div>

        ${PERMISSION_TOOLS.map(tool => {
          const isOpen = state.expandedPermissionToolKey === tool.key;
          return `
            <div class="permission-tool-accordion ${isOpen ? "open" : ""}">
              <button type="button" class="permission-tool-summary" data-permission-tool-toggle="${tool.key}">
                <span>
                  <strong>${tool.name}</strong>
                  <small>${tool.permissions.length} permission parts</small>
                </span>
                <b>${isOpen ? "−" : "+"}</b>
              </button>

              ${isOpen ? `
                <div class="permission-tool-body">
                  ${tool.permissions.map(permission => {
                    const allowedRoles = state.roles.filter(role => getRolePermissionValue(role, tool.key, permission.key).enabled);
                    const addRoleOptions = permissionRoleOptions(tool.key, permission.key);
                    return `
                      <div class="permission-part-row">
                        <div class="permission-part-title">
                          <strong>${permission.label}</strong>
                          <small>${permission.description}</small>
                        </div>

                        <div class="permission-chip-panel">
                          <div class="permission-chip-list">
                            ${allowedRoles.length ? allowedRoles.map(role => {
                              const current = getRolePermissionValue(role, tool.key, permission.key);
                              const positions = current.positions || ["__any__"];
                              const anyPosition = positions.includes("__any__") || !positions.length;
                              return `
                                <div class="permission-role-pill">
                                  <input type="checkbox" name="roleperm__${role.id}__${tool.key}__${permission.key}" checked hidden />
                                  <input type="checkbox" name="rolepos__${role.id}__${tool.key}__${permission.key}" value="__any__" ${anyPosition ? "checked" : ""} hidden />
                                  ${positions.filter(pos => pos !== "__any__").map(pos => `<input type="checkbox" name="rolepos__${role.id}__${tool.key}__${permission.key}" value="${pos}" checked hidden />`).join("")}

                                  <div class="role-pill-top">
                                    <span>${role.name}</span>
                                    <button type="button" class="mini-icon-button" data-remove-permission-role="${permissionToken(tool.key, permission.key, role.id, "role")}">×</button>
                                  </div>

                                  <div class="position-pill-row">
                                    ${anyPosition ? `<span class="position-pill any">Any position</span>` : positions.filter(pos => pos !== "__any__").map(pos => `
                                      <span class="position-pill">${pos}<button type="button" data-remove-permission-position="${permissionToken(tool.key, permission.key, role.id, "position", pos)}">×</button></span>
                                    `).join("")}
                                  </div>

                                  <div class="permission-inline-add">
                                    <select data-position-select="${permissionToken(tool.key, permission.key, role.id, "positionSelect")}">
                                      <option value="">Limit/add position...</option>
                                      <option value="__any__">Any position</option>
                                      ${permissionPositionOptions(anyPosition ? [] : positions)}
                                    </select>
                                    <button type="button" data-add-permission-position="${permissionToken(tool.key, permission.key, role.id, "position")}">Add</button>
                                  </div>
                                </div>
                              `;
                            }).join("") : `<span class="permission-empty-chip">No one assigned yet</span>`}
                          </div>

                          <div class="permission-inline-add add-role-line">
                            <select data-role-select="${tool.key}__${permission.key}" ${addRoleOptions ? "" : "disabled"}>
                              <option value="">Add role...</option>
                              ${addRoleOptions}
                            </select>
                            <button type="button" data-add-permission-role="${tool.key}__${permission.key}" ${addRoleOptions ? "" : "disabled"}>Add</button>
                          </div>
                        </div>
                      </div>
                    `;
                  }).join("")}
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    </form>
  `;
}

function renderToolsTab() {
  const tools = [...TOOL_CATALOG.map(t=>({key:t.id,name:t.title,permissions:PERMISSION_TOOLS.find(p=>p.key===t.id)?.permissions||[]})),...PERMISSION_TOOLS.filter(t=>!TOOL_BY_ID.has(t.key))].sort((a,b)=>(getToolConfig(a.key).name||a.name).localeCompare(getToolConfig(b.key).name||b.name));
  const selected = tools.find(t => t.key === state.expandedPermissionToolKey) || tools[0];
  state.expandedPermissionToolKey = selected.key;
  const cfg=getToolConfig(selected.key),previewImage=toolImageDrafts.has(selected.key)?toolImageDrafts.get(selected.key):cfg.imageData||"",isHomeTool=TOOL_BY_ID.has(selected.key);
  return `<div class="vv-permissions-page">
    <div class="vv-permissions-intro"><div><h3>Permissions</h3><p class="helper">Choose a tool on the left to manage visibility, appearance, and role access. Inactive tools are hidden from other users; system administrators retain access.</p></div><span class="vv-permissions-count">${TOOL_CATALOG.filter(t=>isToolActive(t.id)).length} of ${TOOL_CATALOG.length} home tools active</span></div>
    <div class="vv-permissions-split">
      <aside class="vv-permissions-list">
        <div class="vv-permissions-list-heading">TOOLS <span>${tools.length}</span></div>
        ${tools.map(tool => `<div class="vv-permissions-list-row ${selected.key===tool.key?'selected':''}">
          <button type="button" class="vv-permissions-select" data-permission-tool-toggle="${tool.key}"><strong>${escapeHtml(getToolConfig(tool.key).name||tool.name)}</strong><small>${TOOL_BY_ID.has(tool.key)?"Tool access"+(tool.permissions.length?" · "+tool.permissions.length+" actions":""):"Embedded feature"}</small></button>
          ${TOOL_BY_ID.has(tool.key)?`<button type="button" class="vv-active-toggle ${isToolActive(tool.key)?'is-active':'is-inactive'}" data-toggle-tool-active="${tool.key}" ${appToolsReady&&!toolRolloutPending.has(tool.key)?'':'disabled'} aria-label="${isToolActive(tool.key)?'Deactivate':'Activate'} ${escapeHtml(tool.name)}" title="${isToolActive(tool.key)?'Deactivate':'Activate'} tool">${isToolActive(tool.key)?'Active':'Off'}</button>`:'<span class="helper">Feature</span>'}
        </div>`).join("")}
      </aside>
      <section class="vv-permissions-detail">
        <div class="vv-permissions-detail-head"><div><h3>${escapeHtml(cfg.name||selected.name)}</h3><p class="helper">${isHomeTool?(isToolActive(selected.key)?'Visible to permitted users':'Hidden from other users'):"Embedded feature · action permissions"}</p></div>
          ${isHomeTool?`<button type="button" class="vv-active-toggle vv-active-toggle-large ${isToolActive(selected.key)?'is-active':'is-inactive'}" data-toggle-tool-active="${selected.key}" ${appToolsReady&&!toolRolloutPending.has(selected.key)?'':'disabled'}>${isToolActive(selected.key)?'● Active':'○ Inactive'}</button>`:""}</div>
        ${toolSeedError?`<div class="vv-rollout-error">${escapeHtml(toolSeedError)} <button type="button" class="secondary small" data-seed-tool-settings>Retry setup</button></div>`:""}
        <form class="tool-config-form" data-tool-config-form="${selected.key}">
          <div class="tool-config-grid">
            <label>Tool Name<input name="toolName" value="${escapeHtml(cfg.name||selected.name)}" /></label>
            <label>Description<input name="toolDescription" value="${escapeHtml(cfg.description??TOOL_BY_ID.get(selected.key)?.desc??"")}" /></label>
            <label>Tool Image<input name="toolImage" type="file" accept="image/*" data-tool-image-input="${selected.key}" /></label>
            <div class="vv-tool-artwork-field" data-tool-artwork-preview>${toolArtworkPreview(previewImage)}</div>
          </div>
          <div class="actions"><button type="button" class="secondary small" data-remove-tool-image="${selected.key}">Remove image</button><button type="button" class="small" data-save-tool-config="${selected.key}" ${appToolsReady?"":"disabled"}>Save Tool Settings</button><small data-tool-artwork-status aria-live="polite"></small></div>
        </form>
        ${isHomeTool?renderToolAccessEditor(selected.key):""}
        ${selected.permissions.length?`<div class="vv-permissions-access-head"><h4>Action permissions</h4><p class="helper">Grant specific actions to roles, optionally limited by position. Tool access above does not grant these actions.</p></div>${renderToolPermissionBody(selected)}`:""}
      </section>
    </div>
  </div>`;
}

function toolArtworkPreview(src){return src?`<img class="tool-config-preview" src="${escapeHtml(src)}" alt="Tool image" />`:'<div class="tool-config-preview empty">No image</div>';}
function isCatalogAdminRole(role){return [role.key,role.name].some(v=>["systemadmin","system-admin","system_admin","system admin","dev"].includes(normalizeRoleKey(v)));}
function defaultRoleHasTool(role,key){
  const positions=new Set(["",...(state.positions||[]).map(p=>p.name)]);
  Object.values(role.permissions?.[key]||{}).forEach(p=>(p.positions||[]).forEach(x=>positions.add(x)));
  return [...positions].some(teamPosition=>legacyToolAllowed({uid:"role-default:"+role.id,role:role.key||role.name,roles:[role.key||role.name],accountType:"team",teamPosition},key));
}
function renderToolAccessEditor(key){
  const saved=getToolConfig(key).accessRoles,custom=Array.isArray(saved),roles=state.roles.filter(r=>!isCatalogAdminRole(r));
  return `<section class="vv-access-editor" data-tool-access-form="${escapeHtml(key)}"><div class="vv-permissions-access-head"><h4>Who can see and open this tool?</h4><p class="helper">System admins always have access. ${custom?"Custom role access is active.":"Using previous access defaults. Save a role selection to override them."} ${key==="spaces"?"Non-admin access is read-only; editing spaces remains admin-only.":""}</p></div>
    <div class="vv-role-access-list">${roles.length?roles.map(r=>`<label class="vv-role-access-option"><input type="checkbox" data-tool-access-role value="${escapeHtml(r.id)}" ${(custom?saved.includes(r.id):defaultRoleHasTool(r,key))?"checked":""}><span>${escapeHtml(r.name||r.key)}</span></label>`).join(""):'<p class="helper">No other roles configured.</p>'}</div>
    <div class="actions"><button type="button" class="secondary small" data-reset-tool-access="${escapeHtml(key)}" ${!custom||!appToolsReady?"disabled":""}>Use previous defaults</button><button type="button" class="small" data-save-tool-access="${escapeHtml(key)}" ${!appToolsReady?"disabled":""}>Save role access</button></div></section>`;
}
async function saveToolAccess(key,reset=false){
  if(!hasFullDevAccess(state.session)||!appToolsReady||!TOOL_BY_ID.has(key))throw Error("System admin access and a verified connection are required.");
  const form=$app.querySelector(`[data-tool-access-form="${key}"]`);
  if(!form&&!reset)throw Error("Tool access editor not found.");
  const accessRoles=reset?null:[...form.querySelectorAll("[data-tool-access-role]:checked")].map(e=>e.value).filter(id=>state.roles.some(r=>r.id===id&&!isCatalogAdminRole(r)));
  await setDoc(doc(db,"appTools",key),{key,accessRoles,updatedAt:serverTimestamp()},{merge:true});
  mergeToolConfig(key,{accessRoles});showToast("Tool role access saved.");
}
function renderToolPermissionBody(tool) {
  if (!state.roles.length) return `<div class="empty">Add roles first, then come back here to assign tool permissions.</div>`;
  return `<form id="permissionsForm" class="permissions-form"><div class="permission-tool-body">${tool.permissions.map(permission => {
    const allowedRoles = state.roles.filter(role => getRolePermissionValue(role, tool.key, permission.key).enabled);
    const addRoleOptions = permissionRoleOptions(tool.key, permission.key);
    return `<div class="permission-part-row"><div class="permission-part-title"><strong>${permission.label}</strong><small>${permission.description}</small></div><div class="permission-chip-panel"><div class="permission-chip-list">${allowedRoles.length ? allowedRoles.map(role => {
      const current = getRolePermissionValue(role, tool.key, permission.key);
      const positions = current.positions || ["__any__"];
      const anyPosition = positions.includes("__any__") || !positions.length;
      return `<div class="permission-role-pill"><input type="checkbox" name="roleperm__${role.id}__${tool.key}__${permission.key}" checked hidden /><input type="checkbox" name="rolepos__${role.id}__${tool.key}__${permission.key}" value="__any__" ${anyPosition ? "checked" : ""} hidden />${positions.filter(pos => pos !== "__any__").map(pos => `<input type="checkbox" name="rolepos__${role.id}__${tool.key}__${permission.key}" value="${pos}" checked hidden />`).join("")}<div class="role-pill-top"><span>${role.name}</span><button type="button" class="mini-icon-button" data-remove-permission-role="${permissionToken(tool.key, permission.key, role.id, "role")}">×</button></div><div class="position-pill-row">${anyPosition ? `<span class="position-pill any">Any position</span>` : positions.filter(pos => pos !== "__any__").map(pos => `<span class="position-pill">${pos}<button type="button" data-remove-permission-position="${permissionToken(tool.key, permission.key, role.id, "position", pos)}">×</button></span>`).join("")}</div><div class="permission-inline-add"><select data-position-select="${permissionToken(tool.key, permission.key, role.id, "positionSelect")}"><option value="">Limit/add position...</option><option value="__any__">Any position</option>${permissionPositionOptions(anyPosition ? [] : positions)}</select><button type="button" data-add-permission-position="${permissionToken(tool.key, permission.key, role.id, "position")}">Add</button></div></div>`;
    }).join("") : `<span class="permission-empty-chip">No one assigned yet</span>`}</div><div class="permission-inline-add add-role-line"><select data-role-select="${tool.key}__${permission.key}" ${addRoleOptions ? "" : "disabled"}><option value="">Add role...</option>${addRoleOptions}</select><button type="button" data-add-permission-role="${tool.key}__${permission.key}" ${addRoleOptions ? "" : "disabled"}>Add</button></div></div></div>`;
  }).join("")}</div><div class="actions" style="justify-content:flex-end;"><button type="submit">Save Permissions</button></div></form>`;
}

async function saveToolConfig(toolKey) {
  if(!hasFullDevAccess(state.session))throw Error("Only a system administrator can change tool settings.");
  if(!appToolsReady)throw Error("Tool settings are unavailable. Refresh first.");
  const form = $app.querySelector(`[data-tool-config-form="${toolKey}"]`);
  if(!form)throw Error("Tool settings editor not found.");
  const data={key:toolKey,name:form?.querySelector("[name=toolName]")?.value?.trim()||TOOL_BY_ID.get(toolKey)?.title||PERMISSION_TOOLS.find(t=>t.key===toolKey)?.name||toolKey,description:form?.querySelector("[name=toolDescription]")?.value?.trim()||""};
  if(toolImageDrafts.has(toolKey)){data.imageData=toolImageDrafts.get(toolKey);data.artworkConfigured=true;}
  // Do not write active: a concurrent rollout change must not be undone.
  await setDoc(doc(db,"appTools",toolKey),{...data,updatedAt:serverTimestamp()},{merge:true});
  mergeToolConfig(toolKey,data);toolImageDrafts.delete(toolKey);
  showToast("Tool settings saved.");
}


function resizeToolImage(file, requestedMaxSize = 520, requestedQuality = 0.82, options = {}) {
  return new Promise((resolve, reject) => {
    if (!file.type || !file.type.startsWith("image/")) {
      reject(new Error("Please choose an image file."));
      return;
    }
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxSize = Math.max(64, Number(requestedMaxSize) || 520);
        const outputQuality = Math.max(0.35, Math.min(0.98, Number(requestedQuality) || 0.82));
        const maxBytes = Math.max(250000, Number(options.maxBytes) || 950000);
        const padToSquare = options.padToSquare !== false;
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const drawW = Math.max(1, Math.round(img.width * scale));
        const drawH = Math.max(1, Math.round(img.height * scale));
        canvas.width = padToSquare ? maxSize : drawW;
        canvas.height = padToSquare ? maxSize : drawH;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#f7f2e8";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const drawX = padToSquare ? Math.round((maxSize - drawW) / 2) : 0;
        const drawY = padToSquare ? Math.round((maxSize - drawH) / 2) : 0;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        URL.revokeObjectURL(objectUrl);

        let quality = outputQuality;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        while (dataUrl.length > maxBytes * 0.9 && quality > 0.45) {
          quality -= 0.06;
          dataUrl = canvas.toDataURL("image/jpeg", quality);
        }
        if (dataUrl.length > maxBytes) {
          reject(new Error("That image is still too large after compression. Please try a smaller/simpler image."));
          return;
        }
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("That image could not be read. Please try another image."));
    };
    img.src = objectUrl;
  });
}


function readRawImageData(file) {
  return new Promise((resolve, reject) => {
    if (!file.type || !file.type.startsWith("image/")) {
      reject(new Error("Please choose an image file."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("That image could not be read. Please try another image."));
    reader.readAsDataURL(file);
  });
}


function getImageDimensionsFromDataUrl(src) {
  return new Promise((resolve, reject) => {
    if (!src) return resolve({ width: 0, height: 0 });
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 });
    img.onerror = () => reject(new Error("That image could not be measured."));
    img.src = src;
  });
}

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  if (clean.length !== 6) return null;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return null;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function removeColorFromImageDataUrl(src, colorHex, tolerance = 28) {
  return new Promise((resolve, reject) => {
    const rgb = hexToRgb(colorHex);
    if (!src || !rgb) return reject(new Error("Choose a background color first."));
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const t = Math.max(0, Math.min(255, Number(tolerance) || 0));
        for (let i = 0; i < data.data.length; i += 4) {
          const dr = Math.abs(data.data[i] - rgb.r);
          const dg = Math.abs(data.data[i + 1] - rgb.g);
          const db = Math.abs(data.data[i + 2] - rgb.b);
          if (dr <= t && dg <= t && db <= t) data.data[i + 3] = 0;
        }
        ctx.putImageData(data, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error("That sprite sheet could not be processed."));
    img.src = src;
  });
}

function getLetterlandSpriteMetaFromSettings(settings = getWeeklyThemeSettings()) {
  return {
    width: Number(settings.letterlandSpriteWidth || 0) || 0,
    height: Number(settings.letterlandSpriteHeight || 0) || 0,
    marginX: Number(settings.letterlandSpriteMarginX || 0) || 0,
    marginY: Number(settings.letterlandSpriteMarginY || 0) || 0,
    gapX: Number(settings.letterlandSpriteGapX || 0) || 0,
    gapY: Number(settings.letterlandSpriteGapY || 0) || 0,
    cellW: Number(settings.letterlandSpriteCellW || 0) || 0,
    cellH: Number(settings.letterlandSpriteCellH || 0) || 0
  };
}

function getLetterlandSpriteMetaFromForm(form) {
  const realForm = form || getWeeklyThemesForm();
  const settings = getWeeklyThemeSettings();
  return {
    width: Number(realForm?.querySelector('[name="letterlandSpriteWidth"]')?.value || settings.letterlandSpriteWidth || 0) || 0,
    height: Number(realForm?.querySelector('[name="letterlandSpriteHeight"]')?.value || settings.letterlandSpriteHeight || 0) || 0,
    marginX: Number(realForm?.querySelector('[name="letterlandSpriteMarginX"]')?.value || settings.letterlandSpriteMarginX || 0) || 0,
    marginY: Number(realForm?.querySelector('[name="letterlandSpriteMarginY"]')?.value || settings.letterlandSpriteMarginY || 0) || 0,
    gapX: Number(realForm?.querySelector('[name="letterlandSpriteGapX"]')?.value || settings.letterlandSpriteGapX || 0) || 0,
    gapY: Number(realForm?.querySelector('[name="letterlandSpriteGapY"]')?.value || settings.letterlandSpriteGapY || 0) || 0,
    cellW: Number(realForm?.querySelector('[name="letterlandSpriteCellW"]')?.value || settings.letterlandSpriteCellW || 0) || 0,
    cellH: Number(realForm?.querySelector('[name="letterlandSpriteCellH"]')?.value || settings.letterlandSpriteCellH || 0) || 0
  };
}

function getLetterlandTileCrop(meta, rows, cols, tile) {
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  const w = Math.max(1, Number(meta?.width || 0) || 1);
  const h = Math.max(1, Number(meta?.height || 0) || 1);
  const mx = Math.max(0, Number(meta?.marginX || 0) || 0);
  const my = Math.max(0, Number(meta?.marginY || 0) || 0);
  const gx = Math.max(0, Number(meta?.gapX || 0) || 0);
  const gy = Math.max(0, Number(meta?.gapY || 0) || 0);
  const usableW = Math.max(1, w - (mx * 2) - (gx * (c - 1)));
  const usableH = Math.max(1, h - (my * 2) - (gy * (r - 1)));
  const cellW = Math.max(1, Number(meta?.cellW || 0) || (usableW / c));
  const cellH = Math.max(1, Number(meta?.cellH || 0) || (usableH / r));
  const index = Math.max(0, Math.min((r * c) - 1, (Number(tile) || 1) - 1));
  const x = index % c;
  const y = Math.floor(index / c);
  return { sx: mx + x * (cellW + gx), sy: my + y * (cellH + gy), sw: cellW, sh: cellH, sheetW: w, sheetH: h };
}

function showWeeklyThemesFloatingSave(form) {
  document.querySelectorAll('[data-weekly-theme-floating-save]').forEach(el => el.remove());
  if (!form) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="weekly-theme-floating-save" data-weekly-theme-floating-save><span>Weekly Theme image changed</span><button type="button" data-save-weekly-themes-now>Save Weekly Themes</button></div>`);
}

// Profile photo editor: drag position and zoom share the exact coordinates used by the saved canvas crop.
function updateProfileCropPreview() {
  const stage = document.querySelector("[data-profile-crop-stage]");
  const img = stage?.querySelector("[data-profile-crop-img]");
  const u = state.modal?.user;
  if (!stage || !img || !u || !img.naturalWidth || !img.naturalHeight) return;
  const side = stage.clientWidth;
  const zoom = Math.max(1, Number(u.cropZoom ?? 1.2));
  const scale = Math.max(side / img.naturalWidth, side / img.naturalHeight) * zoom;
  const maxX = Math.max(0, (img.naturalWidth * scale - side) / 2);
  const maxY = Math.max(0, (img.naturalHeight * scale - side) / 2);
  const dx = -((Number(u.cropX ?? 50) - 50) / 50) * maxX;
  const dy = -((Number(u.cropY ?? 50) - 50) / 50) * maxY;
  img.style.transformOrigin = "center center";
  img.style.transform = `translate(${dx}px, ${dy}px) scale(${zoom})`;
}
let profileCropDrag = null;
document.addEventListener("pointerdown", (e) => {
  const stage = e.target.closest?.("[data-profile-crop-stage]");
  if (!stage || !state.modal?.user?.rawProfileImageData) return;
  e.preventDefault();
  const u = state.modal.user;
  profileCropDrag = { id: e.pointerId, stage, x: e.clientX, y: e.clientY, cropX: Number(u.cropX ?? 50), cropY: Number(u.cropY ?? 50) };
  stage.setPointerCapture(e.pointerId);
});
document.addEventListener("pointermove", (e) => {
  const d = profileCropDrag;
  if (!d || d.id !== e.pointerId || !state.modal?.user) return;
  const img = d.stage.querySelector("[data-profile-crop-img]");
  if (!img?.naturalWidth) return;
  const side = d.stage.clientWidth;
  const zoom = Math.max(1, Number(state.modal.user.cropZoom ?? 1.2));
  const scale = Math.max(side / img.naturalWidth, side / img.naturalHeight) * zoom;
  const maxX = Math.max(0, (img.naturalWidth * scale - side) / 2);
  const maxY = Math.max(0, (img.naturalHeight * scale - side) / 2);
  state.modal.user.cropX = maxX ? Math.max(0, Math.min(100, d.cropX - (e.clientX - d.x) * 50 / maxX)) : 50;
  state.modal.user.cropY = maxY ? Math.max(0, Math.min(100, d.cropY - (e.clientY - d.y) * 50 / maxY)) : 50;
  updateProfileCropPreview();
});
for (const eventName of ["pointerup", "pointercancel"]) document.addEventListener(eventName, (e) => {
  if (profileCropDrag?.id === e.pointerId) profileCropDrag = null;
});
document.addEventListener("load", (e) => {
  if (e.target.matches?.("[data-profile-crop-img]")) updateProfileCropPreview();
}, true);

function cropProfileImageToSquare(src, zoom = 1, x = 50, y = 50) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 520;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#f7f2e8";
        ctx.fillRect(0, 0, size, size);
        const baseScale = Math.max(size / img.width, size / img.height);
        const scale = baseScale * Math.max(1, Number(zoom) || 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const maxShiftX = Math.max(0, (drawW - size) / 2);
        const maxShiftY = Math.max(0, (drawH - size) / 2);
        const drawX = (size - drawW) / 2 - ((Number(x) || 50) - 50) / 50 * maxShiftX;
        const drawY = (size - drawH) / 2 - ((Number(y) || 50) - 50) / 50 * maxShiftY;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        let quality = 0.86;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        while (dataUrl.length > 850000 && quality > 0.45) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL("image/jpeg", quality);
        }
        resolve(dataUrl);
      } catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error("That image could not be cropped. Please try another image."));
    img.src = src;
  });
}

function getSeasonTheme(monthValue = state.villageVoiceSelectedMonth) {
  const month = Number(monthValue || 1);
  if ([12,1,2].includes(month)) return "winter";
  if ([3,4,5].includes(month)) return "spring";
  if ([6,7,8].includes(month)) return "summer";
  return "fall";
}

function villageVoiceBlockPresets() {
  return [
    { id: "message", label: "Opening Message", kind: "textarea", placeholder: "Write the opening family message here." },
    { id: "directorNote", label: "Director's Note", kind: "textarea", placeholder: "Add the director note here." },
    { id: "coreChampion", label: "CORE Counts Champion", kind: "champion", placeholder: "Add why this team member is being celebrated." },
    { id: "classroomSpotlight", label: "Classroom Spotlight", kind: "textarea", placeholder: "Add classroom or curriculum highlights here." },
    { id: "importantDates", label: "Important Dates", kind: "dates", placeholder: "Jan 8 - Pajama Day\nJan 15 - Closed for Holiday" }
  ];
}

function makeVillageVoiceBlockId() {
  return `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeVillageVoiceBlocks(draft = {}) {
  const legacy = {
    message: draft.message || "We are excited for another month of learning, growing, and celebrating around the Village.",
    directorNote: draft.directorNote || "Add the director note or monthly family message here.",
    coreChampion: draft.coreQuote || "This champion showed kindness, teamwork, and commitment to our CORE values.",
    classroomSpotlight: draft.classroomSpotlight || "Add classroom highlights, learning themes, or special moments here.",
    importantDates: draft.importantDates || ""
  };
  const presets = villageVoiceBlockPresets();
  const existing = Array.isArray(draft.blocks) ? draft.blocks : [];
  const presetBlocks = presets.map(preset => {
    const found = existing.find(b => b.id === preset.id) || {};
    return {
      ...preset,
      id: preset.id,
      kind: preset.kind || "textarea",
      title: found.title || preset.label,
      content: found.content ?? legacy[preset.id] ?? "",
      backgroundImageData: found.backgroundImageData || "",
      clipArtImageData: found.clipArtImageData || "",
      clipArtSize: found.clipArtSize || "small",
      clipArtPosition: found.clipArtPosition || "top-right",
      backgroundColor: found.backgroundColor || "#ffffff",
      textColor: found.textColor || "#1f2f2a",
      borderStyle: found.borderStyle || "none",
      borderColor: found.borderColor || "#2f6f63",
      columnMode: ["auto", "1", "2"].includes(String(found.columnMode || "auto")) ? String(found.columnMode || "auto") : "auto",
      functionType: found.functionType || ({ coreChampion: "coreChampion", monthlyThemes: "monthlyThemes", letterLand: "letterLand", saveTheDate: "saveTheDate" }[preset.id] || "manual"),
      textStyle: normalizeVillageVoiceTextStyle(found.textStyle)
    };
  });
  const customBlocks = existing
    .filter(b => b && b.id && !presets.some(p => p.id === b.id))
    .map(b => ({
      id: b.id,
      label: b.label || b.title || "New Block",
      kind: b.kind || "textarea",
      placeholder: b.placeholder || "Add content here.",
      title: b.title || b.label || "New Block",
      content: b.content || "",
      backgroundImageData: b.backgroundImageData || "",
      clipArtImageData: b.clipArtImageData || "",
      clipArtSize: b.clipArtSize || "small",
      clipArtPosition: b.clipArtPosition || "top-right",
      backgroundColor: b.backgroundColor || "#ffffff",
      textColor: b.textColor || "#1f2f2a",
      borderStyle: b.borderStyle || "none",
      borderColor: b.borderColor || "#2f6f63",
      columnMode: ["auto", "1", "2"].includes(String(b.columnMode || "auto")) ? String(b.columnMode || "auto") : "auto",
      functionType: b.functionType || "manual",
      textStyle: normalizeVillageVoiceTextStyle(b.textStyle)
    }));
  return [...presetBlocks, ...customBlocks];
}

function normalizeVillageVoiceLayout(draft = {}) {
  const blocks = normalizeVillageVoiceBlocks(draft);
  const ids = new Set(blocks.map(b => b.id));
  const defaultRows = [["coreChampion"], ["message"], ["directorNote"], ["classroomSpotlight"], ["importantDates"]];
  const rawRows = Array.isArray(draft.layout) ? draft.layout : [];
  const rawHasUsableBlock = rawRows.some(row => (Array.isArray(row) ? row : [row]).some(id => ids.has(id)));
  // IMPORTANT: do not throw away a valid saved layout just because it does not contain
  // older migration block ids. That was resetting every drag/drop back to one block per row.
  const rows = rawHasUsableBlock ? rawRows : defaultRows;
  const clean = [];
  const used = new Set();
  rows.forEach(row => {
    const source = (Array.isArray(row) ? row : [row]).slice(0, 2);
    const rowIds = source.map(id => id === VILLAGE_VOICE_EMPTY_SLOT ? VILLAGE_VOICE_EMPTY_SLOT : (ids.has(id) && !used.has(id) ? id : ""));
    const hasReal = rowIds.some(id => id && id !== VILLAGE_VOICE_EMPTY_SLOT);
    if (hasReal) {
      rowIds.forEach(id => { if (id && id !== VILLAGE_VOICE_EMPTY_SLOT) used.add(id); });
      clean.push(rowIds.length > 1 ? rowIds : rowIds.filter(Boolean));
    }
  });
  blocks.forEach(block => { if (!used.has(block.id)) clean.push([block.id]); });
  return clean;
}

function defaultVillageVoiceDraft() {
  const champion = getVillageVoiceChampionUsers()[0] || null;
  const base = {
    title: "The Village Voice",
    month: state.villageVoiceSelectedMonth,
    theme: getSeasonTheme(state.villageVoiceSelectedMonth),
    coreChampionUid: champion?.uid || "",
    headline: "Welcome Back, OVA Families!",
    editionLabel: `${new Date(2026, Number(state.villageVoiceSelectedMonth || 1)-1, 1).toLocaleString("en-US", { month: "long" })}, ${new Date().getFullYear()}`,
    footer: "Oak Village Academy",
    footerTagline: "Learning • Growing • Belonging",
    headerFontFamily: "serif",
    headerTitleSize: "large",
    headlineSize: "medium",
    footerFontFamily: "sans",
    footerSize: "medium"
  };
  base.blocks = normalizeVillageVoiceBlocks(base);
  base.layout = normalizeVillageVoiceLayout(base);
  return base;
}

function currentVillageVoiceDraft() {
  const draft = { ...defaultVillageVoiceDraft(), ...(state.villageVoiceDraft || {}) };
  draft.blocks = normalizeVillageVoiceBlocks(draft);
  const overrideRows = readLocalJson(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY, null);
  if (Array.isArray(overrideRows) && overrideRows.length) {
    draft.layout = overrideRows;
  }
  draft.layout = normalizeVillageVoiceLayout(draft);
  draft.theme = draft.theme || getSeasonTheme(draft.month);
  draft.editionLabel = draft.editionLabel || `${new Date(2026, Number(draft.month || 1)-1, 1).toLocaleString("en-US", { month: "long" })}, ${new Date().getFullYear()}`;
  draft.footerTagline = draft.footerTagline || "Learning • Growing • Belonging";
  draft.headerFontFamily = draft.headerFontFamily || "serif";
  draft.headerTitleSize = draft.headerTitleSize || "large";
  draft.headlineSize = draft.headlineSize || "medium";
  draft.footerFontFamily = draft.footerFontFamily || "sans";
  draft.footerSize = draft.footerSize || "medium";
  return draft;
}

function getVillageVoiceChampionUsers() {
  const seen = new Set();
  return [...(state.users || []), ...(state.roster || [])]
    .filter(u => u && u.uid && u.active !== false)
    .filter(u => {
      if (seen.has(u.uid)) return false;
      seen.add(u.uid);
      return true;
    })
    .sort(byName);
}

function villageVoiceChampionOptions(selectedUid) {
  const users = getVillageVoiceChampionUsers();
  return users.map(u => {
    const name = getUserUsedName(u) || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "Team Member";
    const details = [u.teamPosition || u.position || "", u.email || ""].filter(Boolean).join(" • ");
    return `<option value="${escapeHtml(u.uid)}" ${selectedUid === u.uid ? "selected" : ""}>${escapeHtml(name)}${details ? ` — ${escapeHtml(details)}` : ""}</option>`;
  }).join("");
}

function getVillageVoiceChampion(draft = currentVillageVoiceDraft()) {
  const monthKey = `${draft.year || new Date().getFullYear()}-${String(draft.month || state.villageVoiceSelectedMonth || "01").padStart(2,"0")}`;
  const round = getCoreRound(monthKey);
  const winner = round?.winnerUid ? getCoreUser(round.winnerUid) : null;
  if (winner) return winner;
  const users = getVillageVoiceChampionUsers();
  return users.find(u => u.uid === draft.coreChampionUid) || users[0] || null;
}

function splitVillageVoiceDates(text) {
  return String(text || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function getVillageVoiceBlock(draft, blockId) {
  return (draft.blocks || []).find(b => b.id === blockId) || normalizeVillageVoiceBlocks(draft).find(b => b.id === blockId);
}

function getVillageVoiceFunctionLines(functionType, draft) {
  if (functionType === "importantDates") return renderImportantDatesLines(draft.month);
  if (functionType === "weeklyThemes") return renderWeeklyThemeLines(draft.month);
  if (functionType === "monthlyThemes") return renderVillageVoiceMonthlyThemeLines(draft.month);
  if (functionType === "saveTheDate") return renderVillageVoiceSaveDateLines(draft.month, !!draft.__activeBlockShowNextMonth);
  return [];
}

function defaultVillageVoiceTextStyle() {
  return { fontFamily: "serif", titleSize: "medium", bodySize: "medium", titleStyle: "uppercase", bodyStyle: "normal" };
}

function normalizeVillageVoiceTextStyle(style = {}) {
  return { ...defaultVillageVoiceTextStyle(), ...(style || {}) };
}

function villageVoiceFontCss(value) {
  const fonts = {
    serif: "Georgia, 'Times New Roman', serif",
    sans: "Arial, Helvetica, sans-serif",
    friendly: "'Trebuchet MS', Arial, sans-serif",
    formal: "'Palatino Linotype', Palatino, Georgia, serif",
    bold: "Impact, Arial Black, Arial, sans-serif"
  };
  return fonts[value] || fonts.serif;
}

function villageVoiceTitleSizeCss(value) {
  return ({ small: ".98rem", medium: "1.35rem", large: "1.75rem", xlarge: "2.15rem" })[value] || "1.35rem";
}

function villageVoiceBodySizeCss(value) {
  return ({ small: ".82rem", medium: ".96rem", large: "1.08rem", xlarge: "1.22rem" })[value] || ".96rem";
}

function villageVoiceStyleCss(value, target = "body") {
  if (value === "bold") return "font-weight:900;font-style:normal;text-transform:none;";
  if (value === "italic") return "font-weight:500;font-style:italic;text-transform:none;";
  if (value === "uppercase") return "font-weight:900;font-style:normal;text-transform:uppercase;";
  if (value === "soft") return "font-weight:500;font-style:normal;text-transform:none;letter-spacing:.01em;";
  return target === "title" ? "font-weight:900;font-style:normal;text-transform:none;" : "font-weight:500;font-style:normal;text-transform:none;";
}


function villageVoiceInlineTextStyle(style = {}, target = "body") {
  style = normalizeVillageVoiceTextStyle(style);
  const declarations = [
    `font-family:${villageVoiceFontCss(style.fontFamily)}`,
    `font-size:${target === "title" ? villageVoiceTitleSizeCss(style.titleSize) : villageVoiceBodySizeCss(style.bodySize)}`
  ];
  const extra = villageVoiceStyleCss(target === "title" ? style.titleStyle : style.bodyStyle, target).replace(/;$/,'');
  if (extra) declarations.push(extra);
  return ` style="${declarations.join(';')}"`;
}

function villageVoiceBlockStyleAttr(block = {}) {
  const style = normalizeVillageVoiceTextStyle(block.textStyle);
  const bgColor = block.backgroundColor || "#ffffff";
  const textColor = block.textColor || "#1f2f2a";
  const bgImage = block.backgroundImageData
    ? `linear-gradient(rgba(255,255,255,.76), rgba(255,255,255,.76)), url('${block.backgroundImageData}')`
    : "none";
  const borderStyle = block.borderStyle || "none";
  const borderColor = block.borderColor || "#2f6f63";
  const borderCss = ({ none: "0 solid transparent", solid: `3px solid ${borderColor}`, dashed: `3px dashed ${borderColor}`, dotted: `3px dotted ${borderColor}`, double: `5px double ${borderColor}`, leafy: `4px solid ${borderColor}` })[borderStyle] || "0 solid transparent";
  const parts = [
    `--voice-block-font:${villageVoiceFontCss(style.fontFamily)}`,
    `--voice-block-title-size:${villageVoiceTitleSizeCss(style.titleSize)}`,
    `--voice-block-body-size:${villageVoiceBodySizeCss(style.bodySize)}`,
    `--voice-block-bg:${bgColor}`,
    `--voice-block-bg-image:${bgImage}`,
    `--voice-block-color:${textColor}`,
    `--voice-block-border:${borderCss}`,
    `--voice-block-border-color:${borderColor}`,
    `background-color:${bgColor} !important`,
    `background-image:${bgImage} !important`,
    `color:${textColor} !important`,
    `background-size:cover !important`,
    `background-position:center !important`,
    `border:${borderCss} !important`
  ];
  return ` style="${parts.join(';')}"`;
}

function villageVoicePreviewStyleAttr(draft = {}) {
  const font = villageVoiceFontCss(draft.headerFontFamily || "serif");
  const footerFont = villageVoiceFontCss(draft.footerFontFamily || draft.headerFontFamily || "sans");
  const titleSize = ({ small: "3.2rem", medium: "4.2rem", large: "5.15rem", xlarge: "6rem" })[draft.headerTitleSize || "large"] || "5.15rem";
  const headlineSize = ({ small: ".86rem", medium: "1rem", large: "1.22rem", xlarge: "1.42rem" })[draft.headlineSize || "medium"] || "1rem";
  const footerSize = ({ small: ".78rem", medium: ".9rem", large: "1.05rem", xlarge: "1.2rem" })[draft.footerSize || "medium"] || ".9rem";
  return ` style="--voice-header-font:${font};--voice-header-title-size:${titleSize};--voice-headline-size:${headlineSize};--voice-footer-font:${footerFont};--voice-footer-size:${footerSize};"`;
}

function renderVillageVoiceFontControls(prefix, style = defaultVillageVoiceTextStyle()) {
  style = normalizeVillageVoiceTextStyle(style);
  return `
    <div class="voice-font-grid">
      <label>Font Type
        <select data-village-live data-${prefix}-font-family>
          ${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${style.fontFamily === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>Title Size
        <select data-village-live data-${prefix}-title-size>
          ${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${style.titleSize === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>Content Size
        <select data-village-live data-${prefix}-body-size>
          ${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${style.bodySize === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>Title Style
        <select data-village-live data-${prefix}-title-style>
          ${[["uppercase","Uppercase"],["normal","Normal"],["bold","Bold"],["italic","Italic"]].map(([v,l]) => `<option value="${v}" ${style.titleStyle === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
      <label>Content Style
        <select data-village-live data-${prefix}-body-style>
          ${[["normal","Normal"],["bold","Bold"],["italic","Italic"],["soft","Soft"]].map(([v,l]) => `<option value="${v}" ${style.bodyStyle === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </label>
    </div>`;
}


function villageVoiceOvaColorPalette() {
  return [
    {
      group: "Leaf Greens",
      colors: [
        { name: "Deep Leaf", value: "#1f4d38" },
        { name: "OVA Green", value: "#2f7d45" },
        { name: "Watercolor Green", value: "#6dad5f" },
        { name: "Soft Leaf", value: "#8fca77" },
        { name: "Light Leaf", value: "#a8d88f" },
        { name: "Pale Leaf", value: "#d8efc8" }
      ]
    },
    {
      group: "Yellow / Cream",
      colors: [
        { name: "Yellow Leaf", value: "#d8e86d" },
        { name: "Soft Yellow", value: "#eef4a9" },
        { name: "Warm Cream", value: "#f6efd4" },
        { name: "Paper Cream", value: "#fbf7e8" }
      ]
    },
    {
      group: "Tree / Wood",
      colors: [
        { name: "Light Bark", value: "#f0c18e" },
        { name: "Tree Tan", value: "#d49a63" },
        { name: "Warm Brown", value: "#8b5b36" },
        { name: "Deep Bark", value: "#56371f" }
      ]
    },
    {
      group: "Logo Neutrals",
      colors: [
        { name: "White", value: "#ffffff" },
        { name: "Soft Gray", value: "#eef1ec" },
        { name: "Logo Charcoal", value: "#111512" },
        { name: "Almost Black", value: "#050706" }
      ]
    }
  ];
}

function renderVillageVoiceOvaColorSwatches(blockId) {
  return `<div class="ova-color-palette"><div class="ova-color-palette-title"><strong>OVA Background Colors</strong><small>Tap a swatch to set the block background.</small></div>${villageVoiceOvaColorPalette().map(group => `<div class="ova-color-group"><span>${escapeHtml(group.group)}</span><div class="ova-color-swatches">${group.colors.map(c => `<button type="button" class="ova-color-swatch" title="${escapeHtml(c.name)} ${c.value}" aria-label="Use ${escapeHtml(c.name)} as background" style="background:${c.value}" data-ova-block-color="${escapeHtml(blockId)}" data-ova-color="${c.value}"></button>`).join("")}</div></div>`).join("")}</div>`;
}

function renderVillageVoiceBackgroundPicker(block) {
  const id = escapeHtml(block.id);
  const color = escapeHtml(block.backgroundColor || "#ffffff");
  return `<div class="voice-bg-picker-wrap">
    <button type="button" class="secondary small voice-bg-open-btn" data-open-voice-bg-modal="${id}">Change Background</button>
    <span class="voice-bg-current-chip" style="background:${color}" title="Current background"></span>
    <input type="hidden" data-block-bg-color="${id}" value="${color}" />
  </div>`;
}

function renderVillageVoiceBgModal(block) {
  if (!block || state.villageVoiceBgPickerId !== block.id) return "";
  const id = escapeHtml(block.id);
  const color = escapeHtml(block.backgroundColor || "#ffffff");
  return `<div class="voice-bg-modal-backdrop" data-close-voice-bg-modal>
    <div class="voice-bg-modal" role="dialog" aria-modal="true" aria-label="Choose block background" data-stop-voice-bg-close>
      <div class="voice-bg-modal-head"><h3>Block Background</h3><button type="button" class="secondary small" data-close-voice-bg-modal>×</button></div>
      <p class="helper">Hover a color to preview it. Click to apply it.</p>
      ${renderVillageVoiceOvaColorSwatches(block.id)}
      <label class="voice-custom-color-row">Any Color<input type="color" data-voice-bg-modal-color="${id}" value="${color}" /></label>
      <div class="actions"><button type="button" class="secondary" data-close-voice-bg-modal>Cancel</button><button type="button" data-apply-voice-bg-color="${id}">Use This Color</button></div>
    </div>
  </div>`;
}


function renderVillageVoiceClipArt(block = {}) {
  if (!block.clipArtImageData) return "";
  const size = ["small", "medium", "large"].includes(block.clipArtSize) ? block.clipArtSize : "small";
  const pos = ["top-left", "top-right", "bottom-left", "bottom-right", "center"].includes(block.clipArtPosition) ? block.clipArtPosition : "top-right";
  return `<img class="voice-block-clip-art clip-${size} clip-${pos}" src="${block.clipArtImageData}" alt="Block clip art" />`;
}

function renderVillageVoiceBlockPreview(block, draft, rowIndex = 0, colIndex = 0) {
  if (!block) return "";
  const title = escapeHtml(block.title || block.label || "New Block");
  const blockStyle = villageVoiceBlockStyleAttr(block);
  const titleTextStyle = villageVoiceInlineTextStyle(block.textStyle, "title");
  const bodyTextStyle = villageVoiceInlineTextStyle(block.textStyle, "body");
  const functionType = block.functionType || (block.kind === "champion" ? "coreChampion" : "manual");
  const isSelected = state.expandedVillageVoiceEditorId === block.id || (state.villageVoiceRearrangeMode && state.villageVoicePickedBlock === block.id);
  const normalizedStyle = normalizeVillageVoiceTextStyle(block.textStyle);
  const commonClass = `voice-block voice-kind-${escapeHtml(block.kind || "textarea")} voice-title-size-${escapeHtml(normalizedStyle.titleSize)} voice-body-size-${escapeHtml(normalizedStyle.bodySize)} ${functionType === "coreChampion" ? "voice-champion-block" : ""} ${isSelected ? "voice-preview-selected" : ""}`;
  const clipArt = renderVillageVoiceClipArt(block);
  if (functionType === "coreChampion") {
    const champion = getVillageVoiceChampion(draft);
    return `
      <section class="${commonClass}" data-preview-block="${block.id}" draggable="false" data-voice-row="${rowIndex}" data-voice-col="${colIndex}"${blockStyle}>
        <div class="voice-ribbon">${title}</div>
        <div class="voice-champion-inner">
          <div class="voice-photo-ring"><div class="voice-photo">${champion?.profileImageData ? `<img src="${champion.profileImageData}" alt="${escapeHtml(getUserUsedName(champion))}" />` : `<span>No Photo</span>`}</div></div>
          <div class="voice-champion-copy">
            <h2${titleTextStyle}>${champion ? escapeHtml(getUserUsedName(champion)) : "Choose a staff member"}</h2>
            <p${bodyTextStyle}>${escapeHtml(block.content || block.placeholder || "").replace(/\n/g,"<br>")}</p>
          </div>
        </div>
        ${clipArt}
      ${clipArt}</section>`;
  }
  const functionLines = functionType === "saveTheDate"
    ? renderVillageVoiceSaveDateLines(draft.month, !!block.showNextMonthDates)
    : getVillageVoiceFunctionLines(functionType, draft);
  if (functionType === "letterLand") {
    const items = getVillageVoiceLetterLandItems(draft.month);
    return `<section class="${commonClass} voice-letterland-block" data-preview-block="${block.id}" draggable="false" data-voice-row="${rowIndex}" data-voice-col="${colIndex}"${blockStyle}><h2${titleTextStyle}>${title}</h2>${items.length ? `<div class="voice-letterland-grid">${items.map(item => {
      const visual = item.spriteTile && item.spriteSheet
        ? renderLetterlandSpriteForVoice(item.spriteSheet, item.spriteRows, item.spriteCols, item.spriteTile, `Letterland week ${item.week}`, { width: item.spriteWidth, height: item.spriteHeight, marginX: item.spriteMarginX, marginY: item.spriteMarginY, gapX: item.spriteGapX, gapY: item.spriteGapY, cellW: item.spriteCellW, cellH: item.spriteCellH })
        : item.image
          ? `<img src="${item.image}" alt="Letterland week ${item.week}" />`
          : `<div class="letterland-placeholder">${escapeHtml(item.letterland || "Letterland")}</div>`;
      return `<figure>${visual}<figcaption>Week ${escapeHtml(item.weekOfMonth || item.week)}${item.letterland ? `<br><small>${escapeHtml(item.letterland)}</small>` : ""}</figcaption></figure>`;
    }).join("")}</div>` : `<p>Add Letterland details in Leadership → Weekly Themes.</p>`}</section>`;
  }
  if (["importantDates", "weeklyThemes", "monthlyThemes", "saveTheDate"].includes(functionType)) {
    const emptyText = functionType === "saveTheDate" ? "No Village Voice dates marked for this month yet." : functionType === "monthlyThemes" ? "No monthly themes found for this month yet." : functionType === "importantDates" ? "No important dates found for this month yet." : "No weekly themes found for this month yet.";
    return `<section class="${commonClass} voice-dates-block ${functionType === "saveTheDate" ? "voice-save-date-block" : ""} ${functionType === "monthlyThemes" ? "voice-monthly-themes-block" : ""}" data-preview-block="${block.id}" draggable="false" data-voice-row="${rowIndex}" data-voice-col="${colIndex}"${blockStyle}><h2${titleTextStyle}>${title}</h2>${functionLines.length ? `<ul${bodyTextStyle}>${functionLines.map(d => `<li${bodyTextStyle}>${escapeHtml(d)}</li>`).join("")}</ul>` : `<p${bodyTextStyle}>${emptyText}</p>`}${clipArt}</section>`;
  }
  if (block.kind === "dates") {
    const dates = splitVillageVoiceDates(block.content);
    return `<section class="${commonClass} voice-dates-block" data-preview-block="${block.id}" draggable="false" data-voice-row="${rowIndex}" data-voice-col="${colIndex}"${blockStyle}><h2${titleTextStyle}>${title}</h2>${dates.length ? `<ul${bodyTextStyle}>${dates.map(d => `<li${bodyTextStyle}>${escapeHtml(d)}</li>`).join("")}</ul>` : `<p${bodyTextStyle}>Add dates and reminders here.</p>`}${clipArt}</section>`;
  }
  return `<section class="${commonClass}" data-preview-block="${block.id}" draggable="false" data-voice-row="${rowIndex}" data-voice-col="${colIndex}"${blockStyle}><h2${titleTextStyle}>${title}</h2><p${bodyTextStyle}>${escapeHtml(block.content || block.placeholder || "").replace(/\n/g,"<br>")}</p>${clipArt}</section>`;
}


function renderVillageVoicePreviewRow(row, draft, rowIndex) {
  const raw = (Array.isArray(row) ? row : [row]).slice(0, 2);
  const realCount = raw.filter(id => id && id !== VILLAGE_VOICE_EMPTY_SLOT).length;
  const hasTwo = raw.length > 1 || realCount > 1;
  const blockHtml = (hasTwo ? [raw[0] || VILLAGE_VOICE_EMPTY_SLOT, raw[1] || VILLAGE_VOICE_EMPTY_SLOT] : raw).map((id, colIndex) => {
    const realId = id && id !== VILLAGE_VOICE_EMPTY_SLOT ? id : "";
    const emptyFor = realId ? "" : (raw.find(x => x && x !== VILLAGE_VOICE_EMPTY_SLOT) || "");
    return `<div class="voice-layout-slot ${hasTwo ? "" : "slot-full"} ${realId ? "" : "voice-empty-side-slot voice-open-column-slot"}" data-voice-drop-slot data-voice-row="${rowIndex}" data-voice-col="${colIndex}" ${realId ? "" : `data-empty-column-row="${rowIndex}" data-empty-column-col="${colIndex}" data-empty-side-for="${escapeHtml(emptyFor)}"`}>
      ${realId ? renderVillageVoiceBlockPreview(getVillageVoiceBlock(draft, realId), draft, rowIndex, colIndex) : `<span>Drop here</span>`}
    </div>`;
  }).join("");
  const emptySlot = !hasTwo ? `<div class="voice-layout-slot voice-empty-side-slot" data-voice-drop-slot data-voice-row="${rowIndex}" data-voice-col="1" data-empty-side-for="${escapeHtml(raw[0] || "")}"><span>Drop here to make 2 columns</span></div>` : "";
  return `<div class="voice-preview-row ${hasTwo ? "two-col" : "full-col"}" data-voice-preview-row="${rowIndex}">${blockHtml}${emptySlot}</div>`;
}


function renderVillageVoicePreviewHtml(draft = currentVillageVoiceDraft()) {
  const theme = draft.theme || getSeasonTheme(draft.month);
  const monthName = new Date(2026, Number(draft.month || 1)-1, 1).toLocaleString("en-US", { month: "long" });
  const rows = normalizeVillageVoiceLayout(draft);
  return `
    <div class="voice-flyer-preview theme-${theme}"${villageVoicePreviewStyleAttr(draft)}>
      <div class="voice-snow voice-snow-a">✦</div><div class="voice-snow voice-snow-b">❄</div><div class="voice-snow voice-snow-c">✦</div>
      <header class="voice-cover-header ${state.expandedVillageVoiceEditorId === "flyerHeader" ? "voice-preview-selected" : ""}" data-preview-special="flyerHeader">
        ${state.appSettings?.ovaLogoData ? `<img class="voice-logo-mark voice-logo-img" src="${state.appSettings.ovaLogoData}" alt="OVA logo" />` : `<div class="voice-logo-mark">OVA</div>`}
        <div class="voice-title-stack"><span>${escapeHtml(`${monthName}, ${draft.year || new Date().getFullYear()}`)}</span><h1>${escapeHtml(draft.title || "The Village Voice")}</h1></div>
      </header>
      <main class="voice-dynamic-grid">
        ${renderVillageVoicePreviewRowsMasonry(rows, draft)}
      </main>
      <footer class="voice-footer ${state.expandedVillageVoiceEditorId === "flyerFooter" ? "voice-preview-selected" : ""}" data-preview-special="flyerFooter"><span>${escapeHtml(getVillageVoiceFooterLocations())}</span></footer>
    </div>`;
}


function getVillageVoiceFooterLocations() {
  const activeSchools = (state.schools || []).filter(s => s && s.active !== false);
  const lines = activeSchools.map(s => {
    const name = (s.name || s.code || "School").trim();
    const address = (s.address || "").trim();
    return address ? `${name}: ${address}` : name;
  }).filter(Boolean);
  return lines.length ? lines.join("  •  ") : "Oak Village Academy";
}

function renderVillageVoiceTopBar(draft) {
  const canArrange = hasToolPermission(state.session, "villageVoice", "arrangeFlyer") || hasFullDevAccess(state.session);
  return `
    <div class="voice-top-settings-bar rearrange-on voice-natural-editing">
      <label>Month
        <select name="month" data-village-live data-village-month>
          ${Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0")).map(m => `<option value="${m}" ${draft.month === m ? "selected" : ""}>${new Date(2026, Number(m)-1, 1).toLocaleString("en-US", { month: "long" })}</option>`).join("")}
        </select>
      </label>
      <label>Year<input name="year" data-village-live value="${escapeHtml(draft.year || new Date().getFullYear())}" /></label>
      <input type="hidden" name="theme" value="${escapeHtml(draft.theme || getSeasonTheme(draft.month))}" />
      <div class="voice-top-title-lock"><strong>The Village Voice</strong><span>Footer uses System Admin school locations</span></div>
      <input type="hidden" name="title" value="${escapeHtml(draft.title || "The Village Voice")}" />
      <input type="hidden" name="headline" value="" />
      <input type="hidden" name="footer" value="${escapeHtml(getVillageVoiceFooterLocations())}" />
      <input type="hidden" name="footerTagline" value="" />
    </div>`;
}

function renderVillageVoiceSelectedStyleToolbar(draft) {
  return "";
}

function renderVillageVoiceSelectedBlockEditor(draft) {
  const id = state.expandedVillageVoiceEditorId;
  if (id === "flyerHeader") {
    return `<div class="voice-left-block-editor" data-left-block-editor="flyerHeader">
      <div class="voice-left-block-editor-head"><div><h3>Edit Header Banner</h3><p class="helper">Top banner text and sizing.</p></div><button type="button" class="secondary small" data-close-voice-inline>×</button></div>
      <div class="voice-tab-panel">
        <label>Month<select name="month" data-village-live data-village-month>${Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0")).map(m => `<option value="${m}" ${draft.month === m ? "selected" : ""}>${new Date(2026, Number(m)-1, 1).toLocaleString("en-US", { month: "long" })}</option>`).join("")}</select></label>
        <label>Year<input name="year" data-village-live value="${escapeHtml(draft.year || new Date().getFullYear())}" /></label>
        <label>Banner Title<input name="title" data-village-live value="${escapeHtml(draft.title || "The Village Voice")}" /></label>
        <label>Header Font<select name="headerFontFamily" data-village-live>${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.headerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Title Size<select name="headerTitleSize" data-village-live>${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.headerTitleSize === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
    </div>`;
  }
  if (id === "flyerFooter") {
    return `<div class="voice-left-block-editor" data-left-block-editor="flyerFooter"><div class="voice-left-block-editor-head"><div><h3>Edit Footer Banner</h3><p class="helper">Footer uses System Admin school locations.</p></div><button type="button" class="secondary small" data-close-voice-inline>×</button></div><label>Footer Font<select name="footerFontFamily" data-village-live>${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.footerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>Footer Size<select name="footerSize" data-village-live>${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.footerSize === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>`;
  }
  const block = getVillageVoiceBlock(draft, id);
  if (!block) return "";
  const activeTab = state.villageVoiceSelectedBlockTab === "style" ? "style" : "content";
  const isChampion = (block.functionType || (block.kind === "champion" ? "coreChampion" : "manual")) === "coreChampion";
  const hiddenStyleFields = `
    <input type="hidden" data-block-bg-color="${block.id}" value="${escapeHtml(block.backgroundColor || "#ffffff")}" />
    <input type="hidden" data-block-text-color="${block.id}" value="${escapeHtml(block.textColor || "#1f2f2a")}" />
    <input type="hidden" data-block-bg-data="${block.id}" value="${block.backgroundImageData || ""}" />
    <input type="hidden" data-block-border-style="${block.id}" value="${escapeHtml(block.borderStyle || "none")}" />
    <input type="hidden" data-block-border-color="${block.id}" value="${escapeHtml(block.borderColor || "#2f6f63")}" />
    <input type="hidden" data-block-clip-data="${block.id}" value="${block.clipArtImageData || ""}" />
    <input type="hidden" data-block-clip-size="${block.id}" value="${escapeHtml(block.clipArtSize || "small")}" />
    <input type="hidden" data-block-clip-position="${block.id}" value="${escapeHtml(block.clipArtPosition || "top-right")}" />`;
  const hiddenContentFields = `
    <input type="hidden" data-block-title="${block.id}" value="${escapeHtml(block.title || block.label || "New Block")}" />
    <input type="hidden" data-block-content="${block.id}" value="${escapeHtml(block.content || "")}" />
    <input type="hidden" data-block-function="${block.id}" value="${escapeHtml(block.functionType || "manual")}" />
    <input type="hidden" data-block-column-mode="${block.id}" value="${escapeHtml(block.columnMode || "auto")}" />
    <input type="hidden" data-block-show-next-month="${block.id}" value="${block.showNextMonthDates ? "1" : ""}" />`;
  return `
    <div class="voice-left-block-editor" data-left-block-editor="${block.id}">
      <div class="voice-left-block-editor-head">
        <div><h3>Edit Block</h3><p class="helper">Editing: ${escapeHtml(block.title || block.label || "Block")}</p></div>
        <button type="button" class="secondary small" data-close-voice-inline title="Close editor">×</button>
      </div>
      <div class="voice-editor-tabs" role="tablist" aria-label="Selected block options">
        <button type="button" class="${activeTab === "content" ? "active" : ""}" data-voice-block-tab="content">Content Options</button>
        <button type="button" class="${activeTab === "style" ? "active" : ""}" data-voice-block-tab="style">Background / Text</button>
      </div>
      ${activeTab === "content" ? `
        <div class="voice-tab-panel">
          <label>Block Title<input class="voice-block-title-input" data-village-live data-block-title="${block.id}" value="${escapeHtml(block.title || block.label || "New Block")}" /></label>
          <label>Function
            <select data-village-live data-block-function="${block.id}">
              <option value="manual" ${(block.functionType || "manual") === "manual" ? "selected" : ""}>Manual content</option>
              <option value="coreChampion" ${(block.functionType || "") === "coreChampion" ? "selected" : ""}>CORE Counts person picker</option>
              <option value="saveTheDate" ${(block.functionType || "") === "saveTheDate" ? "selected" : ""}>Save the Date</option>
              <option value="monthlyThemes" ${(block.functionType || "") === "monthlyThemes" ? "selected" : ""}>Monthly Themes</option>
              <option value="letterLand" ${(block.functionType || "") === "letterLand" ? "selected" : ""}>Letter Land images</option>
              <option value="importantDates" ${(block.functionType || "") === "importantDates" ? "selected" : ""}>Pull Important Dates for selected month</option>
              <option value="weeklyThemes" ${(block.functionType || "") === "weeklyThemes" ? "selected" : ""}>Pull Weekly Themes for selected month</option>
            </select>
          </label>
          <label>Column Lock
            <select data-village-live data-block-column-mode="${block.id}">
              ${[["auto","Auto"],["1","Stay 1 Column / Full Width"],["2","Stay in 2 Columns"]].map(([v,l]) => `<option value="${v}" ${(block.columnMode || "auto") === v ? "selected" : ""}>${l}</option>`).join("")}
            </select>
          </label>
          ${(block.functionType || "manual") === "saveTheDate" ? `<label class="voice-check-row"><input type="checkbox" data-village-live data-block-show-next-month="${block.id}" ${block.showNextMonthDates ? "checked" : ""} /> Show next month&apos;s dates also</label>` : `<input type="hidden" data-block-show-next-month="${block.id}" value="${block.showNextMonthDates ? "1" : ""}" />`}
          ${isChampion ? `<label>CORE Counts Champion
            <select name="coreChampionUid" data-village-live data-village-champion>
              <option value="">Choose a team member...</option>
              ${villageVoiceChampionOptions(currentVillageVoiceDraft().coreChampionUid)}
            </select>
          </label>` : ""}
          <label>${block.kind === "dates" ? "Dates / Lines" : "Content"}
            <textarea data-village-live data-block-content="${block.id}" rows="${block.kind === "dates" ? 6 : 5}" placeholder="${escapeHtml(block.placeholder || "")}">${escapeHtml(block.content || "")}</textarea>
          </label>
          <div class="voice-inline-style-grid voice-clipart-grid">
            <label>Clip Art / Small Image<input type="file" accept="image/*" data-village-block-clip="${block.id}" /></label>
            <label>Clip Art Size
              <select data-village-live data-block-clip-size="${block.id}">
                ${[["small","Small"],["medium","Medium"],["large","Large"]].map(([v,l]) => `<option value="${v}" ${(block.clipArtSize || "small") === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            <label>Clip Art Position
              <select data-village-live data-block-clip-position="${block.id}">
                ${[["top-right","Top Right"],["top-left","Top Left"],["bottom-right","Bottom Right"],["bottom-left","Bottom Left"],["center","Center"]].map(([v,l]) => `<option value="${v}" ${(block.clipArtPosition || "top-right") === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            ${block.clipArtImageData ? `<img class="voice-clipart-preview" src="${block.clipArtImageData}" alt="Clip art preview" /><button type="button" class="secondary small" data-clear-voice-clip="${block.id}">Remove Clip Art</button>` : ""}
          </div>
          ${hiddenStyleFields}
        </div>` : `
        <div class="voice-tab-panel">
          ${renderVillageVoiceFontControls(`block-${block.id}`, block.textStyle)}
          <div class="voice-inline-style-grid">
            ${renderVillageVoiceBackgroundPicker(block)}
            <label>Border Style<select data-village-live data-block-border-style="${block.id}">${[["none","No Border"],["solid","Solid"],["dashed","Dashed"],["dotted","Dotted"],["double","Double"],["leafy","Thick OVA"]].map(([v,l]) => `<option value="${v}" ${(block.borderStyle || "none") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            <label>Border Color<input type="color" data-village-live data-block-border-color="${block.id}" value="${escapeHtml(block.borderColor || "#2f6f63")}" /></label>
            <label>Text Color<input type="color" data-village-live data-block-text-color="${block.id}" value="${escapeHtml(block.textColor || "#1f2f2a")}" /></label>
            <label>Background Image<input type="file" accept="image/*" data-village-block-bg="${block.id}" /></label>
            ${block.backgroundImageData ? `<button type="button" class="secondary small" data-clear-voice-bg="${block.id}">Remove Image</button>` : ""}
          </div>
          <input type="hidden" data-block-bg-data="${block.id}" value="${block.backgroundImageData || ""}" />
          ${renderVillageVoiceBgModal(block)}
          ${hiddenContentFields}
        </div>`}
      <p class="helper">Click × to return to the content block list.</p>
    </div>`;
}

function renderVillageVoiceControlsPanel(draft, canArrange) {
  const selectedStyleEditor = renderVillageVoiceSelectedBlockEditor(draft);
  if (selectedStyleEditor) return `
    <div class="card subtle-card voice-controls voice-controls-style-mode">
      ${selectedStyleEditor}
      <div class="voice-hidden-draft-fields" aria-hidden="true">
        ${normalizeVillageVoiceBlocks(draft).map(block => `
          <input type="hidden" data-block-title="${block.id}" value="${escapeHtml(block.title || block.label || "New Block")}" />
          <input type="hidden" data-block-content="${block.id}" value="${escapeHtml(block.content || "")}" />
          <input type="hidden" data-block-function="${block.id}" value="${escapeHtml(block.functionType || "manual")}" />
        `).join("")}
      </div>
      <div class="actions"><button type="button" class="secondary" data-reset-village-voice>Reset to Default</button><button type="button" class="secondary" data-export-village-pdf>Export PDF</button><button type="submit">Save Village Voice</button></div>
    </div>`;
  return `
    <div class="card subtle-card voice-controls voice-controls-clean-menu">
      <div class="voice-controls-head"><h3>Content Blocks</h3></div>
      <div class="voice-layout-hint voice-rearrange-hint">Drag blocks on the preview. Double-click a preview block to edit it.</div>
      ${!canArrange ? `<div class="voice-layout-hint muted">Layout arranging requires the Arrange Printable Layouts permission.</div>` : ""}
      <div class="voice-block-list voice-block-list-clean" data-voice-block-list>
        ${renderVillageVoiceEditorRows(draft, canArrange)}
      </div>
      <div class="actions"><button type="button" class="secondary" data-add-village-block>Add Content Block</button><button type="button" class="secondary" data-reset-village-voice>Reset to Default</button><button type="button" class="secondary" data-export-village-pdf>Export PDF</button><button type="submit">Save Village Voice</button></div>
    </div>`;
}

function renderVillageVoiceEditorBlock(block, canArrange) {
  const expanded = state.expandedVillageVoiceEditorId === block.id;
  return `
    <div class="voice-edit-block ${expanded ? "" : "collapsed"}" draggable="false" data-voice-block="${block.id}">
      <div class="voice-edit-block-head" data-voice-toggle="${block.id}">
        <span class="drag-handle" title="Drag to rearrange">${canArrange ? "☰" : "•"}</span>
        <input class="voice-block-title-input" data-village-live data-block-title="${block.id}" value="${escapeHtml(block.title || block.label)}" />
        <button type="button" class="secondary small" data-voice-collapse="${block.id}">${expanded ? "Collapse" : "Edit"}</button>
      </div>
      <div class="voice-edit-block-body">
        <label>Function
          <select data-village-live data-block-function="${block.id}">
            <option value="manual" ${(block.functionType || "manual") === "manual" ? "selected" : ""}>Manual content</option>
            <option value="coreChampion" ${(block.functionType || "") === "coreChampion" ? "selected" : ""}>CORE Counts person picker</option>
            <option value="saveTheDate" ${(block.functionType || "") === "saveTheDate" ? "selected" : ""}>Save the Date</option>
            <option value="monthlyThemes" ${(block.functionType || "") === "monthlyThemes" ? "selected" : ""}>Monthly Themes</option>
            <option value="letterLand" ${(block.functionType || "") === "letterLand" ? "selected" : ""}>Letter Land images</option>
            <option value="importantDates" ${(block.functionType || "") === "importantDates" ? "selected" : ""}>Pull Important Dates for selected month</option>
            <option value="weeklyThemes" ${(block.functionType || "") === "weeklyThemes" ? "selected" : ""}>Pull Weekly Themes for selected month</option>
          </select>
        </label>
        ${(block.functionType || (block.kind === "champion" ? "coreChampion" : "manual")) === "coreChampion" ? `
          <label>CORE Counts Champion
            <select name="coreChampionUid" data-village-live data-village-champion>
              <option value="">Choose a staff member...</option>
              ${villageVoiceChampionOptions(currentVillageVoiceDraft().coreChampionUid)}
            </select>
          </label>` : ""}
        <label>${block.kind === "dates" ? "Dates / Lines" : "Content"}
          <textarea data-village-live data-block-content="${block.id}" rows="${block.kind === "dates" ? 5 : 4}" placeholder="${escapeHtml(block.placeholder || "")}">${escapeHtml(block.content || "")}</textarea>
        </label>
        <input type="hidden" data-block-column-mode="${block.id}" value="${escapeHtml(block.columnMode || "auto")}" />
        <input type="hidden" data-block-bg-color="${block.id}" value="${escapeHtml(block.backgroundColor || "#ffffff")}" />
        <input type="hidden" data-block-text-color="${block.id}" value="${escapeHtml(block.textColor || "#1f2f2a")}" />
        <input type="hidden" data-block-bg-data="${block.id}" value="${block.backgroundImageData || ""}" />
        <input type="hidden" data-block-clip-data="${block.id}" value="${block.clipArtImageData || ""}" />
        <input type="hidden" data-block-clip-size="${block.id}" value="${escapeHtml(block.clipArtSize || "small")}" />
        <input type="hidden" data-block-clip-position="${block.id}" value="${escapeHtml(block.clipArtPosition || "top-right")}" />
        <p class="helper">Block font, colors, background image, and clip art are in the floating toolbar after you click this block in the preview.</p>
      </div>
    </div>`;
}

function renderVillageVoiceSettingsBlock(draft) {
  const expanded = state.expandedVillageVoiceEditorId === "flyerSettings";
  return `
    <div class="voice-edit-block voice-settings-block ${expanded ? "expanded" : "collapsed"}" data-voice-settings-block>
      <div class="voice-edit-block-head" data-voice-toggle="flyerSettings">
        <span class="drag-handle">⚙</span>
        <strong>Flyer Header + Footer</strong>
        <button type="button" class="secondary small" data-voice-collapse="flyerSettings">${expanded ? "Collapse" : "Edit"}</button>
      </div>
      <div class="voice-edit-block-body voice-settings-compact">
        <label>Month
          <select name="month" data-village-live data-village-month>
            ${Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0")).map(m => `<option value="${m}" ${draft.month === m ? "selected" : ""}>${new Date(2026, Number(m)-1, 1).toLocaleString("en-US", { month: "long" })}</option>`).join("")}
          </select>
        </label>
        <input type="hidden" name="theme" value="${escapeHtml(draft.theme || getSeasonTheme(draft.month))}" />
        <label>Year<input name="year" data-village-live value="${escapeHtml(draft.year || new Date().getFullYear())}" /></label>
        <label>Flyer Title<input name="title" data-village-live value="${escapeHtml(draft.title)}" /></label>
        <label>Main Headline<input name="headline" data-village-live value="${escapeHtml(draft.headline)}" /></label>
        <label>Footer<input name="footer" data-village-live value="${escapeHtml(draft.footer)}" /></label>
        <label>Footer Tagline<input name="footerTagline" data-village-live value="${escapeHtml(draft.footerTagline || "")}" /></label>
        <div class="voice-style-panel">
          <strong>Header Style</strong>
          <div class="voice-font-grid">
            <label>Header Font
              <select name="headerFontFamily" data-village-live>
                ${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.headerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            <label>Title Size
              <select name="headerTitleSize" data-village-live>
                ${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.headerTitleSize === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            <label>Headline Size
              <select name="headlineSize" data-village-live>
                ${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.headlineSize === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            <label>Footer Font
              <select name="footerFontFamily" data-village-live>
                ${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.footerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
            <label>Footer Size
              <select name="footerSize" data-village-live>
                ${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.footerSize === v ? "selected" : ""}>${l}</option>`).join("")}
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>`;
}

function renderVillageVoiceEditorRows(draft, canArrange) {
  const blocks = normalizeVillageVoiceBlocks(draft);
  if (!blocks.length) return `<div class="voice-clean-empty">No content blocks yet.</div>`;
  return blocks.map(block => renderVillageVoiceEditorBlockSummary(block)).join("");
}

function renderVillageVoiceEditorBlockSummary(block) {
  const functionType = block.functionType || (block.kind === "champion" ? "coreChampion" : "manual");
  const functionLabel = ({
    manual: "Manual",
    coreChampion: "CORE Counts",
    saveTheDate: "Save the Date",
    monthlyThemes: "Monthly Themes",
    letterLand: "Letter Land",
    importantDates: "Important Dates",
    weeklyThemes: "Weekly Themes"
  })[functionType] || "Manual";
  const title = block.title || block.label || "New Block";
  return `
    <div class="voice-clean-block-card" data-voice-menu-block="${escapeHtml(block.id)}">
      <div class="voice-clean-block-title">${escapeHtml(title)}</div>
      <div class="voice-clean-block-meta">${escapeHtml(functionLabel)}</div>
    </div>`;
}

function renderPrintablesTabs() {
  const tabs = [
    ["villageVoice", "Village Voice"],
    ["teacherBio", "Teacher Bio"],
    ["doorReminders", "Door Reminders"],
    ["illnessNotice", "Illness Notice"]
  ];
  return `<div class="nav-tabs printables-tabs">${tabs.map(([id, label]) => `<button type="button" class="${state.printableTab === id ? "active" : ""}" data-printable-tab="${id}">${label}</button>`).join("")}</div>`;
}

function printableKindLabel(kind) {
  return ({ teacherBio: "Teacher Bio", doorReminders: "Door Reminders", illnessNotice: "Illness Notice" })[kind] || "Printable";
}

function printableDocSize(kind) {
  return kind === "teacherBio" ? "4 × 6 in" : "Letter / copy paper";
}

function printablePageClass(kind) {
  return kind === "teacherBio" ? "printable-preview-card teacher-bio-size printable-content-page" : "printable-preview-card letter-size printable-content-page";
}

function makePrintableBlockId() {
  return `printable_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function defaultPrintableBlocks(kind) {
  if (kind === "teacherBio") return [
    { id: "teacher", label: "Teacher", title: "Meet The Teacher", kind: "champion", content: "Add a short welcome or teacher introduction here.", functionType: "coreChampion", textStyle: defaultVillageVoiceTextStyle() },
    { id: "about", label: "About Me", title: "About Me", kind: "textarea", content: "Add teacher bio details here.", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() },
    { id: "favorites", label: "Favorite Things", title: "Favorite Things", kind: "textarea", content: "Favorite color, snack, book, or classroom activity.", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() }
  ];
  if (kind === "illnessNotice") return [
    { id: "headline", label: "Notice", title: "Illness Notice", kind: "textarea", content: "We wanted to let families know that there has been a reported illness in the classroom.", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() },
    { id: "details", label: "Details", title: "What To Watch For", kind: "textarea", content: "Please monitor your child for symptoms and contact the office with any questions.", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() },
    { id: "return", label: "Return Reminder", title: "Return Reminder", kind: "textarea", content: "Children may return according to OVA health policies and licensing guidance.", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() }
  ];
  return [];
}

function normalizePrintableBlocks(draft = {}, kind = "teacherBio") {
  const presets = defaultPrintableBlocks(kind);
  const existing = Array.isArray(draft.blocks) ? draft.blocks : [];
  const presetBlocks = presets.map(preset => {
    const found = existing.find(b => b.id === preset.id) || {};
    return {
      ...preset,
      title: found.title || preset.title || preset.label,
      content: found.content ?? preset.content ?? "",
      backgroundImageData: found.backgroundImageData || "",
      clipArtImageData: found.clipArtImageData || "",
      clipArtSize: found.clipArtSize || "small",
      clipArtPosition: found.clipArtPosition || "top-right",
      backgroundColor: found.backgroundColor || "#ffffff",
      textColor: found.textColor || "#1f2f2a",
      borderStyle: found.borderStyle || "none",
      borderColor: found.borderColor || "#2f6f63",
      functionType: found.functionType || preset.functionType || "manual",
      textStyle: normalizeVillageVoiceTextStyle(found.textStyle || preset.textStyle)
    };
  });
  const customBlocks = existing.filter(b => b && b.id && !presets.some(p => p.id === b.id)).map(b => ({
    id: b.id,
    label: b.label || b.title || "New Block",
    kind: b.kind || "textarea",
    placeholder: b.placeholder || "Add content here.",
    title: b.title || b.label || "New Block",
    content: b.content || "",
    backgroundImageData: b.backgroundImageData || "",
    functionType: b.functionType || "manual",
    textStyle: normalizeVillageVoiceTextStyle(b.textStyle)
  }));
  return [...presetBlocks, ...customBlocks];
}

function normalizePrintableLayout(draft = {}, kind = "teacherBio") {
  const blocks = normalizePrintableBlocks(draft, kind);
  const ids = new Set(blocks.map(b => b.id));
  const defaultRows = kind === "teacherBio" ? [["teacher"], ["about", "favorites"]] : [["headline"], ["details"], ["return"]];
  const rows = Array.isArray(draft.layout) ? draft.layout : defaultRows;
  const clean = [];
  const used = new Set();
  rows.forEach(row => {
    const rowIds = (Array.isArray(row) ? row : [row]).filter(id => ids.has(id) && !used.has(id)).slice(0, 2);
    if (rowIds.length) { rowIds.forEach(id => used.add(id)); clean.push(rowIds); }
  });
  blocks.forEach(block => { if (!used.has(block.id)) clean.push([block.id]); });
  return clean;
}

function defaultPrintableDraft(kind) {
  const champion = getVillageVoiceChampionUsers()[0] || null;
  const base = {
    kind,
    title: printableKindLabel(kind),
    subtitle: kind === "teacherBio" ? "Oak Village Academy" : "Oak Village Academy",
    classroom: "",
    noticeDate: todayIso(),
    month: state.villageVoiceSelectedMonth,
    theme: "spring",
    coreChampionUid: champion?.uid || "",
    footer: "Oak Village Academy",
    headerFontFamily: "serif",
    headerTitleSize: kind === "teacherBio" ? "medium" : "large",
    headlineSize: "medium",
    footerFontFamily: "sans",
    footerSize: "medium"
  };
  base.blocks = normalizePrintableBlocks(base, kind);
  base.layout = normalizePrintableLayout(base, kind);
  return base;
}

function currentPrintableDraft(kind) {
  const saved = state.printableDrafts?.[kind] || {};
  const draft = { ...defaultPrintableDraft(kind), ...saved, kind };
  draft.blocks = normalizePrintableBlocks(draft, kind);
  draft.layout = normalizePrintableLayout(draft, kind);
  return draft;
}

function getPrintableBlock(draft, kind, blockId) {
  return (draft.blocks || []).find(b => b.id === blockId) || normalizePrintableBlocks(draft, kind).find(b => b.id === blockId);
}

function renderPrintablePreviewHtml(kind, draft = currentPrintableDraft(kind)) {
  const rows = normalizePrintableLayout(draft, kind);
  return `<div class="${printablePageClass(kind)}"${villageVoicePreviewStyleAttr(draft)}>
    <div class="printable-preview-mark">OVA</div>
    <h1 style="font-family:${villageVoiceFontCss(draft.headerFontFamily || "serif")};font-size:${kind === "teacherBio" ? "30px" : "42px"};">${escapeHtml(draft.title || printableKindLabel(kind))}</h1>
    ${kind === "illnessNotice" ? `<div class="printable-meta-line"><strong>Location:</strong> ${escapeHtml(draft.classroom || "____________")} &nbsp; <strong>Date:</strong> ${escapeHtml(draft.noticeDate || todayIso())}</div>` : ""}
    ${draft.subtitle ? `<p class="printable-subtitle">${escapeHtml(draft.subtitle)}</p>` : ""}
    <div class="voice-dynamic-grid printable-block-grid">
      ${rows.map(row => `<div class="voice-preview-row ${row.length > 1 ? "two-col" : "full-col"}">${row.map(id => renderVillageVoiceBlockPreview(getPrintableBlock(draft, kind, id), draft)).join("")}</div>`).join("")}
    </div>
    <div class="printable-preview-footer">${escapeHtml(draft.footer || "Oak Village Academy")}</div>
  </div>`;
}

function renderPrintableSettingsBlock(kind, draft) {
  const expanded = state.expandedVillageVoiceEditorId === `${kind}Settings`;
  return `<div class="voice-edit-block voice-settings-block ${expanded ? "expanded" : "collapsed"}" data-voice-settings-block>
    <div class="voice-edit-block-head" data-voice-toggle="${kind}Settings"><span class="drag-handle">⚙</span><strong>${printableKindLabel(kind)} Settings</strong><button type="button" class="secondary small" data-voice-collapse="${kind}Settings">${expanded ? "Collapse" : "Edit"}</button></div>
    <div class="voice-edit-block-body">
      <label>Printable Title<input name="title" data-printable-live value="${escapeHtml(draft.title || printableKindLabel(kind))}" /></label>
      <label>Subtitle<input name="subtitle" data-printable-live value="${escapeHtml(draft.subtitle || "")}" /></label>
      ${kind === "illnessNotice" ? `<label>Building / Classroom<select name="noticeSpaceId" data-notice-space><option value="">Custom / previous location</option>${sharedSpaceOptions("",draft.noticeSpaceId||"",true)}</select></label><label>Location on flyer<input name="classroom" data-printable-live value="${escapeHtml(draft.classroom || "")}" placeholder="Infant 1, Toddler 2..." /></label><label>Date<input type="date" name="noticeDate" data-printable-live value="${escapeHtml(draft.noticeDate || todayIso())}" /></label>` : ""}
      <label>Month
        <select name="month" data-printable-live>${Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0")).map(m => `<option value="${m}" ${draft.month === m ? "selected" : ""}>${new Date(2026, Number(m)-1, 1).toLocaleString("en-US", { month: "long" })}</option>`).join("")}</select>
      </label>
      <label>Footer<input name="footer" data-printable-live value="${escapeHtml(draft.footer || "Oak Village Academy")}" /></label>
      <div class="voice-style-panel"><strong>Header / Footer Style</strong><div class="voice-font-grid">
        <label>Header Font<select name="headerFontFamily" data-printable-live>${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.headerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Title Size<select name="headerTitleSize" data-printable-live>${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.headerTitleSize === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Footer Font<select name="footerFontFamily" data-printable-live>${[["serif","Classic Serif"],["sans","Clean Sans"],["friendly","Friendly"],["formal","Formal"],["bold","Bold Display"]].map(([v,l]) => `<option value="${v}" ${draft.footerFontFamily === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Footer Size<select name="footerSize" data-printable-live>${[["small","Small"],["medium","Medium"],["large","Large"],["xlarge","Extra Large"]].map(([v,l]) => `<option value="${v}" ${draft.footerSize === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div></div>
    </div>
  </div>`;
}

function renderPrintableEditorRows(kind, draft) {
  return normalizePrintableLayout(draft, kind).map(row => `<div class="voice-editor-row ${row.length > 1 ? "two-col" : "full-col"}">${row.map(id => renderVillageVoiceEditorBlock(getPrintableBlock(draft, kind, id), false)).join("")}</div>`).join("");
}

function renderGenericPrintableTab(kind) {
  const draft = currentPrintableDraft(kind);
  return `<form id="${kind}Form" class="village-voice-layout printable-builder-form" data-printable-kind="${kind}">
    <div class="card subtle-card voice-controls">
      <h3>${printableKindLabel(kind)} Editor</h3>
      <p class="helper">${printableDocSize(kind)}. Uses the same editable content block system as Village Voice.</p>
      ${kind === "illnessNotice" ? renderIllnessNoticeTemplatePanel() : ""}
      ${renderPrintableSettingsBlock(kind, draft)}
      <div class="voice-block-list" data-printable-block-list>${renderPrintableEditorRows(kind, draft)}</div>
      <div class="actions"><button type="button" class="secondary" data-add-printable-block="${kind}">Add Content Block</button>${kind === "illnessNotice" ? `<button type="button" class="secondary" data-save-illness-template>Save As Reusable Flyer</button><button type="button" class="secondary" data-copy-illness-email>Copy Email Text</button>` : ""}<button type="button" class="secondary" data-export-printable-pdf="${kind}">Export PDF</button><button type="submit">Save ${printableKindLabel(kind)}</button></div>
    </div>
    <div class="voice-page-wrap" data-printable-preview>${renderPrintablePreviewHtml(kind, draft)}</div>
  </form>`;
}

function renderIllnessNoticeTemplatePanel() {
  return `<div class="card slim-card illness-template-panel"><strong>Saved Illness Flyers</strong><div class="helper">Reuse a saved notice, then change classroom and date.</div><div class="template-chip-row">${state.illnessNoticeTemplates.length ? state.illnessNoticeTemplates.map(t => `<button type="button" class="secondary small" data-load-illness-template="${t.id}">${escapeHtml(t.title || "Saved Flyer")}</button>`).join("") : `<span class="empty">No saved illness flyers yet.</span>`}</div></div>`;
}

function renderDoorRemindersPreview(draft = state.printableDrafts?.doorReminders || {}) {
  const month = draft.month || state.villageVoiceSelectedMonth;
  const dateLines = renderImportantDatesLines(month);
  const customLines = splitVillageVoiceDates(draft.customReminders || "");
  return `<div class="printable-preview-card letter-size printable-content-page"><div class="printable-preview-mark">OVA</div><h1>${escapeHtml(draft.title || "Door Reminders")}</h1><p class="printable-subtitle">${new Date(2026, Number(month)-1, 1).toLocaleString("en-US", { month: "long" })}</p><div class="door-reminder-list">${[...dateLines, ...customLines].length ? `<ul>${[...dateLines, ...customLines].map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : `<p>No important dates or custom reminders for this month yet.</p>`}</div><div class="printable-preview-footer">${escapeHtml(draft.footer || "Oak Village Academy")}</div></div>`;
}


function getSelectedTeacherBioUser(draft = currentPrintableDraft("teacherBio")) {
  return state.users.find(u => u.uid === (draft.teacherUid || state.session?.uid)) || state.users[0] || state.session || {};
}

function renderTeacherBioPreview(draft = currentPrintableDraft("teacherBio")) {
  const user = getSelectedTeacherBioUser(draft);
  const name = `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Employee Name";
  const position = user.teamPosition || user.position || "";
  return `<div class="printable-preview-card teacher-bio-size teacher-bio-printable teacher-bio-modern">
    <div class="teacher-bio-brand">
      ${state.appSettings?.ovaLogoData ? `<img class="teacher-bio-brand-logo" src="${state.appSettings.ovaLogoData}" alt="OVA logo" />` : `<span class="teacher-bio-brand-monogram">OVA</span>`}
      <div><span class="teacher-bio-brand-name">Oak Village Academy</span><span class="teacher-bio-brand-subtitle">Meet Our Team</span></div>
    </div>
    <div class="teacher-bio-hero">
      <div class="teacher-bio-photo">${user.profileImageData ? `<img src="${user.profileImageData}" alt="${escapeHtml(name)}" />` : `<span>Photo coming soon</span>`}</div>
      <div class="teacher-bio-identity"><h1>${escapeHtml(user.usedName || user.firstName || name)}</h1><p>${escapeHtml(position || "OVA Team Member")}</p></div>
    </div>
    <div class="teacher-bio-lines">
      <p><strong>Education</strong><span>${escapeHtml(normalizeEducationList(user.educationList || user.education).map(educationDisplayText).filter(Boolean).join(", ") || "Not provided")}</span></p>
      <p><strong>In Early Education Since</strong><span>${escapeHtml(user.earlyEducationStart || "Not provided")}</span></p>
    </div>
    <div class="teacher-bio-summary">
      <h2>A Little About ${escapeHtml(user.usedName || user.firstName || "Me")}</h2>
      <p>${escapeHtml(user.leaderSummary || "Leader summary has not been added yet.")}</p>
    </div>
    <div class="teacher-bio-footer">Growing together at Oak Village Academy</div>
  </div>`;
}

function renderTeacherBioTab() {
  const draft = currentPrintableDraft("teacherBio");
  const selectedUid = draft.teacherUid || state.session?.uid || state.users[0]?.uid || "";
  return `<form id="teacherBioForm" class="village-voice-layout printable-builder-form" data-printable-kind="teacherBio">
    <div class="card subtle-card voice-controls">
      <h3>Teacher Bio Printable</h3>
      <p class="helper">This printable is automatic. Pick a user and it pulls their profile picture, name, position, education, early childhood start date, and leader summary.</p>
      <label>Employee
        <select name="teacherUid" data-teacher-bio-live>
          ${state.users.map(u => `<option value="${u.uid}" ${selectedUid === u.uid ? "selected" : ""}>${escapeHtml(`${u.firstName || ""} ${u.lastName || ""}`.trim())}${u.usedName ? ` — ${escapeHtml(u.usedName)}` : ""}</option>`).join("")}
        </select>
      </label>
      <div class="card slim-card">
        <strong>Profile data used</strong>
        <p class="helper">Teachers update their own education, early childhood start date, and reason by clicking their name at the top. Leaders can add the printable summary from the user editor.</p>
      </div>
      <div class="actions"><button type="button" class="secondary" data-export-printable-pdf="teacherBio">Export PDF</button><button type="submit">Save Teacher Bio Selection</button></div>
    </div>
    <div class="voice-page-wrap" data-teacher-bio-preview>${renderTeacherBioPreview({ ...draft, teacherUid: selectedUid })}</div>
  </form>`;
}

function updateTeacherBioDraftFromForm(form) {
  const draft = { ...currentPrintableDraft("teacherBio"), teacherUid: form.teacherUid?.value || "" };
  state.printableDrafts = { ...(state.printableDrafts || {}), teacherBio: draft };
  return draft;
}

function renderTeacherBioPreviewOnly() {
  const form = document.getElementById("teacherBioForm");
  const preview = form?.querySelector("[data-teacher-bio-preview]");
  if (!form || !preview) return;
  const draft = updateTeacherBioDraftFromForm(form);
  preview.innerHTML = renderTeacherBioPreview(draft);
}

function renderDoorRemindersTab() {
  const draft = state.printableDrafts?.doorReminders || { customReminders: "", title: "Door Reminders", footer: "Oak Village Academy", month: state.villageVoiceSelectedMonth };
  const month = draft.month || state.villageVoiceSelectedMonth;
  const dateLines = renderImportantDatesLines(month);
  return `<form id="doorRemindersForm" class="village-voice-layout printable-builder-form">
    <div class="card subtle-card voice-controls"><h3>Door Reminders Editor</h3><p class="helper">Automatically pulls Important Dates for the selected month. Add custom reminders underneath.</p>
      <label>Title<input name="title" data-door-live value="${escapeHtml(draft.title || "Door Reminders")}" /></label>
      <label>Month<select name="month" data-door-live>${Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0")).map(m => `<option value="${m}" ${month === m ? "selected" : ""}>${new Date(2026, Number(m)-1, 1).toLocaleString("en-US", { month: "long" })}</option>`).join("")}</select></label>
      <div class="card slim-card"><strong>Auto Important Dates</strong><div class="simple-list">${dateLines.length ? dateLines.map(l => `<div class="simple-list-row"><span>${escapeHtml(l)}</span></div>`).join("") : `<div class="empty">No important dates found for this month.</div>`}</div></div>
      <label>Custom Reminders<textarea name="customReminders" data-door-live rows="8" placeholder="Add one reminder per line.">${escapeHtml(draft.customReminders || "")}</textarea></label>
      <label>Footer<input name="footer" data-door-live value="${escapeHtml(draft.footer || "Oak Village Academy")}" /></label>
      <div class="actions"><button type="button" class="secondary" data-export-door-pdf>Export PDF</button><button type="submit">Save Door Reminders</button></div>
    </div>
    <div class="voice-page-wrap" data-door-preview>${renderDoorRemindersPreview(draft)}</div>
  </form>`;
}
function renderSimplePrintableTab(kind) {
  if (kind === "doorReminders") return renderDoorRemindersTab();
  if (kind === "teacherBio") return renderTeacherBioTab();
  if (kind === "illnessNotice") return renderGenericPrintableTab(kind);
  return `<div class="empty">Printable tab coming soon.</div>`;
}

function renderVillageVoiceTool() {
  state.currentView = "villageVoice";
  if (!hasToolPermission(state.session, "villageVoice", "editFlyer") && !hasFullDevAccess(state.session)) { renderHome(); return; }
  const draft = currentVillageVoiceDraft();
  const canArrange = hasToolPermission(state.session, "villageVoice", "arrangeFlyer") || hasFullDevAccess(state.session);
  const active = state.printableTab || "villageVoice";
  const villageIsEditing = active === "villageVoice" && state.villageVoiceEditorOpen === true;
  state.villageVoiceRearrangeMode = false;
  const villageVoiceTabHtml = villageIsEditing ? `
        <form id="villageVoiceForm" class="village-voice-layout village-voice-focus-mode voice-natural-drag-enabled">
          <button type="button" class="voice-close-focus-editor" data-close-village-editor>Close editor</button>
          ${renderVillageVoiceTopBar(draft)}
          ${renderVillageVoiceControlsPanel(draft, canArrange)}
          <div class="voice-preview-side">
            <div class="voice-page-wrap" data-village-preview>${renderVillageVoicePreviewHtml(draft)}</div>
          </div>
        </form>` : `
        <div class="village-voice-start-screen">
          <div class="village-voice-start-actions">
            <div><h3>The Village Voice</h3><p class="helper">Open the focused editor when you are ready to make changes.</p></div>
            <button type="button" data-start-village-editor>Start editing</button>
          </div>
          <div class="voice-page-wrap village-voice-start-preview" data-village-preview>${renderVillageVoicePreviewHtml(draft)}</div>
        </div>`;
  $app.innerHTML = pageShell(`
    <section class="card village-voice-editor printables-editor ${villageIsEditing ? "voice-editor-fullscreen" : ""}">
      ${villageIsEditing ? "" : `<div class="section-head">
        <div><h2>Printables</h2><p class="helper">Create printable items used throughout the year.</p></div>
        <button type="button" class="secondary" data-action="home">Back Home</button>
      </div>
      ${renderPrintablesTabs()}`}
      ${active === "villageVoice" ? villageVoiceTabHtml : renderSimplePrintableTab(active)}
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}

function getLastFormFieldValue(form, selector, fallback = "") {
  const matches = Array.from(form?.querySelectorAll(selector) || []);
  if (!matches.length) return fallback;
  const live = matches.findLast ? matches.findLast(el => el.matches("[data-village-live], [data-printable-live]")) : matches.slice().reverse().find(el => el.matches("[data-village-live], [data-printable-live]"));
  const picked = live || matches[matches.length - 1];
  return picked?.value ?? fallback;
}

function updateVillageVoiceDraftFromForm(form) {
  if (!form) return currentVillageVoiceDraft();
  const draft = currentVillageVoiceDraft();
  draft.title = getLastFormFieldValue(form, `[name="title"]`, draft.title || "The Village Voice")?.trim() || "The Village Voice";
  draft.month = getLastFormFieldValue(form, `[name="month"]`, state.villageVoiceSelectedMonth) || state.villageVoiceSelectedMonth;
  draft.theme = getLastFormFieldValue(form, `[name="theme"]`, draft.theme || getSeasonTheme(draft.month)) || getSeasonTheme(draft.month);
  draft.coreChampionUid = form.coreChampionUid?.value || draft.coreChampionUid || "";
  draft.headline = getLastFormFieldValue(form, `[name="headline"]`, draft.headline || "")?.trim() || "";
  draft.year = getLastFormFieldValue(form, `[name="year"]`, draft.year || new Date().getFullYear())?.trim() || draft.year || new Date().getFullYear();
  draft.editionLabel = `${new Date(2026, Number(draft.month || 1)-1, 1).toLocaleString("en-US", { month: "long" })}, ${draft.year}`;
  draft.footer = getLastFormFieldValue(form, `[name="footer"]`, draft.footer || "Oak Village Academy")?.trim() || "Oak Village Academy";
  draft.footerTagline = getLastFormFieldValue(form, `[name="footerTagline"]`, draft.footerTagline || "Learning • Growing • Belonging")?.trim() || "Learning • Growing • Belonging";
  draft.headerFontFamily = getLastFormFieldValue(form, `[name="headerFontFamily"]`, draft.headerFontFamily || "serif") || "serif";
  draft.headerTitleSize = getLastFormFieldValue(form, `[name="headerTitleSize"]`, draft.headerTitleSize || "large") || "large";
  draft.headlineSize = getLastFormFieldValue(form, `[name="headlineSize"]`, draft.headlineSize || "medium") || "medium";
  draft.footerFontFamily = getLastFormFieldValue(form, `[name="footerFontFamily"]`, draft.footerFontFamily || "sans") || "sans";
  draft.footerSize = getLastFormFieldValue(form, `[name="footerSize"]`, draft.footerSize || "medium") || "medium";
  draft.blocks = normalizeVillageVoiceBlocks(draft).map(block => ({
    ...block,
    title: form.querySelector(`[data-block-title="${block.id}"]`)?.value?.trim() || block.title || block.label || "New Block",
    content: form.querySelector(`[data-block-content="${block.id}"]`)?.value ?? block.content ?? "",
    backgroundImageData: getLastFormFieldValue(form, `[data-block-bg-data="${block.id}"]`, block.backgroundImageData || ""),
    clipArtImageData: getLastFormFieldValue(form, `[data-block-clip-data="${block.id}"]`, block.clipArtImageData || ""),
    clipArtSize: getLastFormFieldValue(form, `[data-block-clip-size="${block.id}"]`, block.clipArtSize || "small"),
    clipArtPosition: getLastFormFieldValue(form, `[data-block-clip-position="${block.id}"]`, block.clipArtPosition || "top-right"),
    backgroundColor: getLastFormFieldValue(form, `[data-block-bg-color="${block.id}"]`, block.backgroundColor || "#ffffff"),
    textColor: getLastFormFieldValue(form, `[data-block-text-color="${block.id}"]`, block.textColor || "#1f2f2a"),
    borderStyle: getLastFormFieldValue(form, `[data-block-border-style="${block.id}"]`, block.borderStyle || "none"),
    borderColor: getLastFormFieldValue(form, `[data-block-border-color="${block.id}"]`, block.borderColor || "#2f6f63"),
    functionType: form.querySelector(`[data-block-function="${block.id}"]`)?.value || block.functionType || ({ coreChampion: "coreChampion", monthlyThemes: "monthlyThemes", letterLand: "letterLand", saveTheDate: "saveTheDate" }[block.id] || "manual"),
    showNextMonthDates: (() => { const el = form.querySelector(`[data-block-show-next-month="${block.id}"]`); return el ? (el.type === "checkbox" ? el.checked : el.value === "1") : !!block.showNextMonthDates; })(),
    textStyle: normalizeVillageVoiceTextStyle({
      fontFamily: form.querySelector(`[data-block-${block.id}-font-family]`)?.value || block.textStyle?.fontFamily,
      titleSize: form.querySelector(`[data-block-${block.id}-title-size]`)?.value || block.textStyle?.titleSize,
      bodySize: form.querySelector(`[data-block-${block.id}-body-size]`)?.value || block.textStyle?.bodySize,
      titleStyle: form.querySelector(`[data-block-${block.id}-title-style]`)?.value || block.textStyle?.titleStyle,
      bodyStyle: form.querySelector(`[data-block-${block.id}-body-style]`)?.value || block.textStyle?.bodyStyle
    })
  }));
  state.villageVoiceDraft = { ...(state.villageVoiceDraft || {}), ...draft };
  saveVillageVoiceSessionDraft(state.villageVoiceDraft);
  return draft;
}

function renderVillageVoicePreviewOnly() {
  const form = document.getElementById("villageVoiceForm");
  const preview = form?.querySelector("[data-village-preview]");
  if (!form || !preview) return;
  const draft = updateVillageVoiceDraftFromForm(form);
  preview.innerHTML = renderVillageVoicePreviewHtml(draft);
}


const VILLAGE_VOICE_DND_DEBUG_KEY = "villageVoiceDragDropDebug";
window.VillageVoiceDragDebug = window.VillageVoiceDragDebug || {
  enable() { localStorage.setItem(VILLAGE_VOICE_DND_DEBUG_KEY, "1"); window.VV_DND_DEBUG = true; console.info("[Village Voice DND] Debug ON - now click and drag a Village Voice block. You should see pointerdown/dragstart/dragover/drop logs."); },
  disable() { localStorage.removeItem(VILLAGE_VOICE_DND_DEBUG_KEY); window.VV_DND_DEBUG = false; console.info("[Village Voice DND] Debug OFF"); },
  status() { const on = localStorage.getItem(VILLAGE_VOICE_DND_DEBUG_KEY) === "1" || window.VV_DND_DEBUG === true; console.info("[Village Voice DND] Debug status:", on ? "ON" : "OFF"); return on; },
  test() { console.info("[Village Voice DND] Debug object is loaded. Current view:", state.currentView, "Village form exists:", !!document.getElementById("villageVoiceForm")); },
  dump() { const draft = currentVillageVoiceDraft(); const out = { currentView: state.currentView, expandedEditor: state.expandedVillageVoiceEditorId || "", layout: normalizeVillageVoiceLayout(draft), blocks: normalizeVillageVoiceBlocks(draft).map(b => ({ id: b.id, title: b.title || b.label || "" })), savedSession: readLocalJson(VILLAGE_VOICE_SESSION_KEY, null)?.layout || null, explicitOverride: readLocalJson(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY, null) || null }; console.table(out.layout.map((row, i) => ({ row: i, left: row[0] || "FULL WIDTH", right: row[1] || "", renders: row.length > 1 ? "2 columns" : "full width" }))); console.info("[Village Voice DND] dump", out); return out; }
};
console.info("[Village Voice DND] tracer loaded. Enable with VillageVoiceDragDebug.enable(); check with VillageVoiceDragDebug.test();");
function villageVoiceDndDebugOn() {
  return localStorage.getItem(VILLAGE_VOICE_DND_DEBUG_KEY) === "1" || window.VV_DND_DEBUG === true;
}
function villageVoiceDndLog(label, data = {}) {
  if (!villageVoiceDndDebugOn()) return;
  try {
    console.groupCollapsed(`[Village Voice DND] ${label}`);
    Object.entries(data).forEach(([k, v]) => console.log(k, v));
    console.groupEnd();
  } catch (_) {
    console.log(`[Village Voice DND] ${label}`, data);
  }
}
function villageVoiceLayoutSnapshot() {
  try { return JSON.parse(JSON.stringify(normalizeVillageVoiceLayout(currentVillageVoiceDraft()))); } catch (_) { return null; }
}

function scrollElementInsideContainer(el, container) {
  if (!el || !container) return;
  const elRect = el.getBoundingClientRect();
  const cRect = container.getBoundingClientRect();
  const delta = (elRect.top - cRect.top) - ((cRect.height - elRect.height) / 2);
  container.scrollTo({ top: container.scrollTop + delta, behavior: "smooth" });
}

function focusVillageVoiceEditingSection(id) {
  if (!id) return;
  requestAnimationFrame(() => {
    const safeId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : String(id).replace(/"/g, '\"');
    const editEl = document.querySelector(`[data-left-block-editor="${safeId}"], [data-voice-block="${safeId}"]`);
    const previewEl = id === "flyerHeader" ? document.querySelector(".voice-cover-header") : (id === "flyerFooter" ? document.querySelector(".voice-footer") : document.querySelector(`[data-preview-block="${safeId}"]`));
    const editScroller = editEl?.closest(".voice-controls");
    const previewScroller = previewEl?.closest(".voice-page-wrap");
    scrollElementInsideContainer(editEl, editScroller);
    // Keep the visible preview stable; only center it if the page wrap itself is scrollable.
    if (previewScroller && previewScroller.scrollHeight > previewScroller.clientHeight + 8) scrollElementInsideContainer(previewEl, previewScroller);
  });
}

function removeVoiceBlockFromLayout(layout, id) {
  return (layout || []).map(row => (Array.isArray(row) ? row : [row]).filter(x => x !== id)).filter(row => row.length);
}

function cleanVillageVoiceLayoutRows(rows) {
  const clean = [];
  const used = new Set();
  (rows || []).forEach(row => {
    const source = (Array.isArray(row) ? row : [row]).slice(0, 2);
    const nextRow = source.map(id => id === VILLAGE_VOICE_EMPTY_SLOT ? VILLAGE_VOICE_EMPTY_SLOT : (id && !used.has(id) ? id : ""));
    if (nextRow.some(id => id && id !== VILLAGE_VOICE_EMPTY_SLOT)) {
      nextRow.forEach(id => { if (id && id !== VILLAGE_VOICE_EMPTY_SLOT) used.add(id); });
      clean.push(nextRow.length > 1 ? nextRow : nextRow.filter(Boolean));
    }
  });
  return clean;
}


function applyVillageVoiceColumnLocks(draft) {
  const blocks = normalizeVillageVoiceBlocks(draft);
  const byId = new Map(blocks.map(b => [b.id, b]));
  let rows = normalizeVillageVoiceLayout(draft).map(row => [...row]);
  rows = rows.flatMap(row => {
    const real = row.filter(id => id && id !== VILLAGE_VOICE_EMPTY_SLOT);
    if (real.some(id => byId.get(id)?.columnMode === "1")) {
      const out = [];
      row.forEach(id => { if (id && id !== VILLAGE_VOICE_EMPTY_SLOT) out.push([id]); });
      return out;
    }
    if (row.length === 1 && byId.get(row[0])?.columnMode === "2") return [[row[0], VILLAGE_VOICE_EMPTY_SLOT]];
    return [row];
  });
  draft.layout = cleanVillageVoiceLayoutRows(rows);
  return draft;
}

function persistVillageVoiceExplicitLayout(cleanRows) {
  try { writeLocalJson(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY, cleanRows); } catch (err) { console.warn("Village Voice layout override save failed", err); }
  window.__villageVoiceLastExplicitLayout = cleanRows;
}

function setVillageVoiceLayoutAfterDrop(draft, rows) {
  const clean = cleanVillageVoiceLayoutRows(rows);
  persistVillageVoiceExplicitLayout(clean);
  const nextDraft = { ...(state.villageVoiceDraft || {}), ...draft, layout: clean };
  state.villageVoiceDraft = nextDraft;
  state.villageVoiceDraft.layout = clean;
  saveVillageVoiceSessionDraft(state.villageVoiceDraft);
  const sessionRows = readLocalJson(VILLAGE_VOICE_SESSION_KEY, null)?.layout || null;
  const overrideRows = readLocalJson(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY, null) || null;
  villageVoiceDndLog("save-layout", {
    requestedRows: rows,
    cleanedRows: clean,
    normalizedAfterSave: normalizeVillageVoiceLayout(state.villageVoiceDraft),
    savedSessionRows: sessionRows,
    explicitOverrideRows: overrideRows
  });
  console.info("[Village Voice DND] APPLIED LAYOUT", clean.map((row, i) => ({ row: i, left: row[0] || "", right: row[1] || "", renders: row.length > 1 ? "2 columns" : "full width" })));
  // v150: do not rebuild the whole app after a drop. Rebuilding $app caused
  // the browser to jump back to the top every time a block was moved.
  const form = document.getElementById("villageVoiceForm");
  const preview = form?.querySelector("[data-village-preview]");
  if (form && preview) {
    const draftNow = currentVillageVoiceDraft();
    preview.innerHTML = renderVillageVoicePreviewHtml(draftNow);
  } else {
    renderVillageVoiceTool();
  }
}

function computeVillageVoiceRowsForMove(dragId, targetId, placement) {
  if (!dragId || !targetId || dragId === targetId) return null;
  const draft = currentVillageVoiceDraft();
  const originalRows = normalizeVillageVoiceLayout(draft).map(row => [...row]);
  const rows = removeVoiceBlockFromLayout(originalRows, dragId).map(row => row.filter(Boolean));
  const targetRowIndex = rows.findIndex(row => row.includes(targetId));
  if (targetRowIndex < 0) return null;
  const targetRow = rows[targetRowIndex];

  const insertColumnRow = (index, side) => rows.splice(index, 0, side === "right" ? [VILLAGE_VOICE_EMPTY_SLOT, dragId] : [dragId, VILLAGE_VOICE_EMPTY_SLOT]);

  if (placement === "slotFullBefore") {
    rows.splice(targetRowIndex, 0, [dragId]);
  } else if (placement === "slotLeftBefore") {
    insertColumnRow(targetRowIndex, "left");
  } else if (placement === "slotRightBefore") {
    insertColumnRow(targetRowIndex, "right");
  } else if (placement === "slotFullAfter") {
    rows.splice(targetRowIndex + 1, 0, [dragId]);
  } else if (placement === "slotLeftAfter") {
    insertColumnRow(targetRowIndex + 1, "left");
  } else if (placement === "slotRightAfter") {
    insertColumnRow(targetRowIndex + 1, "right");
  } else if (placement === "left" || placement === "right") {
    const pairedRow = placement === "left" ? [dragId, targetId] : [targetId, dragId];
    const displaced = targetRow.filter(id => id !== targetId && id !== dragId);
    rows[targetRowIndex] = pairedRow;
    if (displaced.length) rows.splice(targetRowIndex + 1, 0, ...displaced.map(id => [id]));
  } else if (placement === "aboveFull") {
    rows.splice(targetRowIndex, 0, [dragId]);
  } else if (placement === "belowFull") {
    rows.splice(targetRowIndex + 1, 0, [dragId]);
  } else if (placement === "above") {
    const colIndex = targetRow.indexOf(targetId);
    if (targetRow.length > 1 && colIndex >= 0) rows.splice(targetRowIndex, 0, colIndex === 0 ? [dragId, VILLAGE_VOICE_EMPTY_SLOT] : [VILLAGE_VOICE_EMPTY_SLOT, dragId]);
    else rows.splice(targetRowIndex, 0, [dragId]);
  } else {
    const colIndex = targetRow.indexOf(targetId);
    if (targetRow.length > 1 && colIndex >= 0) rows.splice(targetRowIndex + 1, 0, colIndex === 0 ? [dragId, VILLAGE_VOICE_EMPTY_SLOT] : [VILLAGE_VOICE_EMPTY_SLOT, dragId]);
    else rows.splice(targetRowIndex + 1, 0, [dragId]);
  }
  return { draft, originalRows, rows: cleanVillageVoiceLayoutRows(rows) };
}


function findVillageVoiceBlockElementById(id) {
  if (!id) return null;
  return Array.from(document.querySelectorAll('[data-preview-block], [data-voice-block]')).find(el => (el.dataset.previewBlock || el.dataset.voiceBlock) === id) || null;
}

// v143: Natural Village Voice rearrange system ported from the standalone prototype.
// Uses frozen drop zones + live preview. No L/C/R dot anchors.
function villageVoiceRowsToNaturalSegments(rows) {
  const segs = [];
  const normalized = (rows || []).map(row => (Array.isArray(row) ? row : [row]).slice(0, 2));
  for (let i = 0; i < normalized.length; i++) {
    const row = normalized[i];
    const isColumn = row.length > 1 || row.includes(VILLAGE_VOICE_EMPTY_SLOT);
    if (!isColumn) {
      const id = row.find(x => x && x !== VILLAGE_VOICE_EMPTY_SLOT);
      if (id) segs.push({ type: "full", id });
      continue;
    }
    const seg = { type: "columns", left: [], right: [] };
    while (i < normalized.length) {
      const two = normalized[i];
      const twoCol = two.length > 1 || two.includes(VILLAGE_VOICE_EMPTY_SLOT);
      if (!twoCol) break;
      if (two[0] && two[0] !== VILLAGE_VOICE_EMPTY_SLOT) seg.left.push(two[0]);
      if (two[1] && two[1] !== VILLAGE_VOICE_EMPTY_SLOT) seg.right.push(two[1]);
      i++;
    }
    i--;
    if (seg.left.length || seg.right.length) segs.push(seg);
  }
  return segs;
}

function villageVoiceNaturalSegmentsToRows(segs) {
  const rows = [];
  (segs || []).forEach(seg => {
    if (!seg) return;
    if (seg.type === "full" && seg.id) rows.push([seg.id]);
    if (seg.type === "columns") {
      const max = Math.max(seg.left?.length || 0, seg.right?.length || 0);
      for (let i = 0; i < max; i++) {
        rows.push([seg.left?.[i] || VILLAGE_VOICE_EMPTY_SLOT, seg.right?.[i] || VILLAGE_VOICE_EMPTY_SLOT]);
      }
    }
  });
  return cleanVillageVoiceLayoutRows(rows);
}

function renderVillageVoicePreviewRowsMasonry(rows, draft) {
  const segments = villageVoiceRowsToNaturalSegments(rows);
  return segments.map((seg, segIndex) => {
    if (seg.type === "full") {
      return `<div class="voice-preview-row full-col voice-natural-full-row" data-voice-preview-row="${segIndex}" data-vv-natural-full-seg="${segIndex}"><div class="voice-layout-slot slot-full" data-voice-drop-slot>${renderVillageVoiceBlockPreview(getVillageVoiceBlock(draft, seg.id), draft, segIndex, 0)}</div></div>`;
    }
    const renderSide = (side, colIndex) => {
      const items = (seg[side] || []).map((id, index) => `<div class="voice-layout-slot voice-natural-slot" data-vv-natural-seg="${segIndex}" data-vv-natural-side="${side}" data-vv-natural-index="${index}" data-voice-drop-slot>${renderVillageVoiceBlockPreview(getVillageVoiceBlock(draft, id), draft, segIndex, colIndex)}</div>`).join("");
      return `<div class="voice-masonry-col voice-natural-stack" data-vv-natural-stack data-vv-natural-seg="${segIndex}" data-vv-natural-side="${side}">${items}</div>`;
    };
    return `<div class="voice-preview-row two-col voice-masonry-row voice-natural-column-row" data-voice-preview-row="${segIndex}" data-vv-natural-col-seg="${segIndex}">${renderSide("left", 0)}${renderSide("right", 1)}</div>`;
  }).join("");
}

function vvNaturalClone(obj) { return JSON.parse(JSON.stringify(obj)); }
function vvNaturalFindBlock(segs, id) {
  for (let si = 0; si < (segs || []).length; si++) {
    const s = segs[si];
    if (s?.type === "full" && s.id === id) return { kind: "full", seg: si };
    if (s?.type === "columns") {
      for (const side of ["left", "right"]) {
        const index = (s[side] || []).indexOf(id);
        if (index > -1) return { kind: "col", seg: si, side, index };
      }
    }
  }
  return null;
}
function vvNaturalRemoveBlock(segs, id) {
  const p = vvNaturalFindBlock(segs, id);
  if (!p) return null;
  if (p.kind === "full") segs.splice(p.seg, 1);
  else {
    segs[p.seg][p.side].splice(p.index, 1);
    if (!segs[p.seg].left.length && !segs[p.seg].right.length) segs.splice(p.seg, 1);
  }
  return p;
}
function vvNaturalEnsureColumnSeg(segs, segIndex) {
  if (!segs[segIndex] || segs[segIndex].type !== "columns") {
    segs.splice(Math.min(segIndex, segs.length), 0, { type: "columns", left: [], right: [] });
  }
  return segs[Math.min(segIndex, segs.length - 1)];
}
function vvNaturalAdjustedSegAfterRemove(target, source, segs) {
  let seg = Number(target.seg || 0);
  if (source?.kind === "full" && source.seg < seg) seg--;
  if (source?.kind === "col" && source.seg < seg && !segs[source.seg]) seg--;
  return Math.max(0, Math.min(seg, segs.length));
}
function vvNaturalInsertFullAtColumnRow(segs, id, target) {
  const seg = segs[target.seg];
  if (!seg || seg.type !== "columns") { segs.splice(Math.min(target.seg, segs.length), 0, { type: "full", id }); return segs; }
  const row = Math.max(0, Math.min(Number(target.index || 0), Math.max(seg.left.length, seg.right.length)));
  const above = { type: "columns", left: seg.left.slice(0, row), right: seg.right.slice(0, row) };
  const below = { type: "columns", left: seg.left.slice(row), right: seg.right.slice(row) };
  const repl = [];
  if (above.left.length || above.right.length) repl.push(above);
  repl.push({ type: "full", id });
  if (below.left.length || below.right.length) repl.push(below);
  segs.splice(target.seg, 1, ...repl);
  return segs;
}
function vvNaturalApplyMove(segsIn, id, target) {
  const segs = vvNaturalClone(segsIn || []);
  const source = vvNaturalFindBlock(segs, id);
  if (!source || !target) return segs;
  const sameFullTarget = target.kind === "fullRow" && source.kind === "full" && source.seg === target.seg;
  vvNaturalRemoveBlock(segs, id);
  if (target.kind === "end") { segs.push({ type: "full", id }); return segs; }
  if (target.kind === "fullRow") {
    const segIndex = sameFullTarget ? source.seg : vvNaturalAdjustedSegAfterRemove(target, source, segs);
    if (target.slot === "c") {
      const existing = segs[segIndex];
      if (existing?.type === "full") {
        const displaced = existing.id;
        existing.id = id;
        if (source.kind === "col") {
          const s = vvNaturalEnsureColumnSeg(segs, Math.min(source.seg, segs.length));
          s[source.side].splice(Math.min(source.index, s[source.side].length), 0, displaced);
        } else segs.splice(Math.min(source.seg, segs.length), 0, { type: "full", id: displaced });
      } else segs.splice(segIndex, 0, { type: "full", id });
      return segs;
    }
    const existing = sameFullTarget ? null : segs[segIndex];
    if (existing?.type === "full") {
      const other = existing.id;
      segs.splice(segIndex, 1, target.slot === "l" ? { type: "columns", left: [id], right: [other] } : { type: "columns", left: [other], right: [id] });
    } else {
      segs.splice(segIndex, 0, target.slot === "l" ? { type: "columns", left: [id], right: [] } : { type: "columns", left: [], right: [id] });
    }
    return segs;
  }
  if (target.slot === "c") {
    return vvNaturalInsertFullAtColumnRow(segs, id, { ...target, seg: vvNaturalAdjustedSegAfterRemove(target, source, segs) });
  }
  const targetSeg = vvNaturalAdjustedSegAfterRemove(target, source, segs);
  const seg = vvNaturalEnsureColumnSeg(segs, targetSeg);
  const side = target.slot === "l" ? "left" : "right";
  let idx = Math.min(Number(target.index || 0), seg[side].length);
  if (source.kind === "col" && source.seg === targetSeg && source.side === side && source.index < target.index) idx = Math.max(0, idx - 1);
  seg[side].splice(idx, 0, id);
  return segs;
}

function vvNaturalBaseSegments() {
  return villageVoiceRowsToNaturalSegments(normalizeVillageVoiceLayout(currentVillageVoiceDraft()));
}
function vvNaturalRowsAfterMove(dragId, target) {
  return villageVoiceNaturalSegmentsToRows(vvNaturalApplyMove(window.__vvNaturalBaseSegments || vvNaturalBaseSegments(), dragId, target));
}
function vvNaturalTargetKey(t) { return t ? `${t.kind}:${t.slot}:${t.seg}:${t.index}` : ""; }
function vvNaturalEncode(t) { try { return encodeURIComponent(JSON.stringify({ kind: t.kind, slot: t.slot, seg: t.seg, index: t.index })); } catch (_) { return ""; } }
function vvNaturalDecode(value) { try { return JSON.parse(decodeURIComponent(String(value || "").replace(/^natural:/, ""))); } catch (_) { return null; } }


// v146: compatibility helpers for the natural Village Voice rearrange system.
// These replace the old dot-anchor helpers that were removed during the merge.
function getVillageVoiceDraggedId(e) {
  return state.villageVoiceDraggedBlock || state.villageVoicePickedBlock || e?.dataTransfer?.getData?.("application/x-village-voice-block") || e?.dataTransfer?.getData?.("text/plain") || "";
}

function getVoiceDropTarget(e) {
  const form = document.getElementById("villageVoiceForm");
  if (!form || !e?.target || !form.contains(e.target)) return null;
  return e.target.closest?.("[data-preview-block], [data-voice-block], [data-voice-drop-slot]") || null;
}

function getVillageVoiceDndChoice(e) {
  const direct = e?.target?.closest?.("[data-voice-dnd-choice]");
  if (direct) return direct;
  if (!state.villageVoiceRearrangeMode) return null;
  if (!state.villageVoicePickedBlock && !state.villageVoiceDraggedBlock && !window.__vvPointerRearrange) return null;
  if (!Number.isFinite(e?.clientX) || !Number.isFinite(e?.clientY)) return null;
  return getVillageVoiceChoiceAtPoint(e.clientX, e.clientY);
}

function ensureVillageVoiceCursorRing() {
  let ring = document.querySelector("[data-voice-dnd-cursor-ring]");
  if (!ring) {
    ring = document.createElement("div");
    ring.className = "voice-dnd-cursor-ring";
    ring.dataset.voiceDndCursorRing = "1";
    ring.innerHTML = `<span></span>`;
    document.body.appendChild(ring);
  }
  return ring;
}

function updateVillageVoiceCursorRing(e) {
  if (!state.villageVoiceRearrangeMode) return;
  if (!state.villageVoicePickedBlock && !state.villageVoiceDraggedBlock && !window.__vvPointerRearrange) return;
  if (!e || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY) || (e.clientX === 0 && e.clientY === 0)) return;
  const ring = ensureVillageVoiceCursorRing();
  ring.style.left = `${Math.round(e.clientX)}px`;
  ring.style.top = `${Math.round(e.clientY)}px`;
  ring.classList.add("visible");
}

function hideVillageVoiceCursorRing() {
  document.querySelector("[data-voice-dnd-cursor-ring]")?.remove();
}

function selectVillageVoiceBlockForRearrange(blockId, pointerEvent = null) {
  if (!state.villageVoiceRearrangeMode || !blockId) return false;
  state.villageVoicePickedBlock = blockId;
  state.villageVoiceDraggedBlock = blockId;
  document.querySelectorAll("[data-preview-block]").forEach(el => {
    el.classList.toggle("voice-preview-selected", el.dataset.previewBlock === blockId);
    el.setAttribute("draggable", "false");
  });
  clearVillageVoiceDropMarkers(true);
  renderVillageVoiceDropChoices(null, blockId);
  if (pointerEvent) updateVillageVoiceCursorRing(pointerEvent);
  return true;
}

function clearVillageVoicePickedBlock() {
  state.villageVoiceRearrangeMode = false;
  state.villageVoicePickedBlock = "";
  state.villageVoiceDraggedBlock = "";
  window.__vvPointerRearrange = null;
  window.__vvNaturalTargets = [];
  window.__vvNaturalBaseSegments = null;
  document.querySelectorAll("[data-preview-block]").forEach(el => {
    el.classList.remove("voice-preview-selected", "voice-drop-preview-moving");
    el.setAttribute("draggable", "false");
  });
  hideVillageVoiceCursorRing();
  document.querySelector("[data-vv-natural-drop-hint]")?.remove();
  document.querySelector("[data-voice-dnd-choice-layer]")?.remove();
  try { vvNaturalRestoreCurrentPreview(); } catch (_) {}
  clearVillageVoiceDropMarkers();
}

function renderVillageVoiceDropChoices(target, draggedId) {
  if (!draggedId || !state.villageVoiceRearrangeMode) return;
  window.__vvNaturalBaseSegments = vvNaturalBaseSegments();
  window.__vvNaturalTargets = [];
  document.querySelector("[data-voice-dnd-choice-layer]")?.remove();
  vvNaturalEnsureDropHint();
  const preview = document.querySelector(".voice-flyer-preview");
  if (!preview) return;
  preview.querySelectorAll("[data-vv-natural-full-seg]").forEach(full => {
    const seg = Number(full.dataset.vvNaturalFullSeg);
    const r = full.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const gap = 12;
    const colW = (r.width - gap) / 2;
    const y = r.top + r.height / 2;
    window.__vvNaturalTargets.push({ kind: "fullRow", slot: "l", seg, index: 0, y, box: { left: r.left, top: r.top, width: colW, height: r.height } });
    window.__vvNaturalTargets.push({ kind: "fullRow", slot: "c", seg, index: 0, y, box: { left: r.left, top: r.top, width: r.width, height: r.height } });
    window.__vvNaturalTargets.push({ kind: "fullRow", slot: "r", seg, index: 0, y, box: { left: r.left + colW + gap, top: r.top, width: colW, height: r.height } });
  });
  preview.querySelectorAll("[data-vv-natural-col-seg]").forEach(col => {
    const seg = Number(col.dataset.vvNaturalColSeg);
    const baseSeg = (window.__vvNaturalBaseSegments || [])[seg] || { left: [], right: [] };
    const r = col.getBoundingClientRect();
    const leftStack = col.querySelector('[data-vv-natural-stack][data-vv-natural-side="left"]')?.getBoundingClientRect();
    const rightStack = col.querySelector('[data-vv-natural-stack][data-vv-natural-side="right"]')?.getBoundingClientRect();
    if (!leftStack || !rightStack || !r.width) return;
    const maxRows = Math.max(baseSeg.left?.length || 0, baseSeg.right?.length || 0);
    const rowBoundaryY = (i) => {
      const prev = Array.from(col.querySelectorAll(`[data-vv-natural-index="${i - 1}"]`)).map(el => el.getBoundingClientRect());
      const next = Array.from(col.querySelectorAll(`[data-vv-natural-index="${i}"]`)).map(el => el.getBoundingClientRect());
      if (prev.length && next.length) return (Math.max(...prev.map(x => x.bottom)) + Math.min(...next.map(x => x.top))) / 2;
      if (next.length) return Math.max(r.top + 18, Math.min(...next.map(x => x.top)) - 12);
      if (prev.length) return Math.min(r.bottom + 28, Math.max(...prev.map(x => x.bottom)) + 18);
      return r.top + 42;
    };
    for (let i = 0; i <= maxRows; i++) {
      const y = rowBoundaryY(i);
      window.__vvNaturalTargets.push({ kind: "columnRow", slot: "l", seg, index: i, y, box: { left: leftStack.left, top: y - 34, width: leftStack.width, height: 68 } });
      window.__vvNaturalTargets.push({ kind: "columnRow", slot: "c", seg, index: i, y, box: { left: leftStack.left, top: y - 28, width: rightStack.right - leftStack.left, height: 56 } });
      window.__vvNaturalTargets.push({ kind: "columnRow", slot: "r", seg, index: i, y, box: { left: rightStack.left, top: y - 34, width: rightStack.width, height: 68 } });
    }
  });
  const pr = preview.getBoundingClientRect();
  const last = Array.from(window.__vvNaturalTargets).sort((a, b) => (b.box?.top || 0) - (a.box?.top || 0))[0];
  const endTop = last ? Math.max(last.box.top + last.box.height + 12, pr.bottom - 32) : pr.top + 80;
  window.__vvNaturalTargets.push({ kind: "end", slot: "c", seg: (window.__vvNaturalBaseSegments || []).length, index: 0, y: endTop + 35, box: { left: pr.left + 18, top: endTop, width: Math.max(120, pr.width - 36), height: 70 } });
}

function vvNaturalChooseTarget(x, y) {
  const preview = document.querySelector(".voice-flyer-preview");
  const pr = preview?.getBoundingClientRect();
  if (!pr || x < pr.left || x > pr.right || y < pr.top || y > pr.bottom + 160) return null;
  const targets = window.__vvNaturalTargets || [];
  const rows = targets.filter(t => t.slot === "c").sort((a, b) => Math.abs(y - a.y) - Math.abs(y - b.y));
  const row = rows[0];
  if (!row || Math.abs(y - row.y) > 130) return null;
  const center = targets.find(t => t.kind === row.kind && t.seg === row.seg && t.index === row.index && t.slot === "c") || row;
  const rel = (x - center.box.left) / Math.max(center.box.width, 1);
  const slot = rel < 0.36 ? "l" : (rel > 0.64 ? "r" : "c");
  const picked = targets.find(t => t.kind === row.kind && t.seg === row.seg && t.index === row.index && t.slot === slot) || center;
  return picked;
}

function getVillageVoiceChoiceAtPoint(x, y) {
  const t = vvNaturalChooseTarget(x, y);
  vvNaturalShowDropHint(t);
  if (!t) return null;
  const placement = `natural:${vvNaturalEncode(t)}`;
  return { dataset: { targetId: "__natural", placement }, __vvNaturalTarget: t };
}

function makeVillageVoiceNaturalChoice(target) {
  if (!target) return null;
  return { dataset: { targetId: "__natural", placement: `natural:${vvNaturalEncode(target)}` }, __vvNaturalTarget: target };
}

function vvNaturalEnsureDropHint() {
  let hint = document.querySelector("[data-vv-natural-drop-hint]");
  if (!hint) {
    hint = document.createElement("div");
    hint.className = "vv-natural-drop-hint";
    hint.dataset.vvNaturalDropHint = "1";
    document.body.appendChild(hint);
  }
  return hint;
}
function vvNaturalShowDropHint(t) {
  // v155: natural dragging uses the live preview only; no extra visual drop indicators.
  document.querySelector("[data-vv-natural-drop-hint]")?.remove();
}
function vvNaturalRestoreCurrentPreview() {
  const grid = document.querySelector(".voice-dynamic-grid");
  if (!grid) return;
  const draft = currentVillageVoiceDraft();
  grid.classList.remove("vv-natural-previewing");
  grid.innerHTML = renderVillageVoicePreviewRowsMasonry(normalizeVillageVoiceLayout(draft), draft);
}

function previewVillageVoiceDropLayout(dragId, targetId, placement) {
  if (!dragId || !placement || !String(placement).startsWith("natural:")) return;
  const target = vvNaturalDecode(placement);
  if (!target) return;
  const grid = document.querySelector(".voice-dynamic-grid");
  if (!grid) return;
  const draft = currentVillageVoiceDraft();
  grid.classList.add("vv-natural-previewing");
  const rows = vvNaturalRowsAfterMove(dragId, target);
  grid.innerHTML = renderVillageVoicePreviewRowsMasonry(rows, draft);
  grid.querySelector(`[data-preview-block="${CSS.escape(dragId)}"]`)?.classList.add("voice-drop-preview-moving");
}

function restoreVillageVoicePreviewAfterDropHover() {
  document.querySelector("[data-vv-natural-drop-hint]")?.classList.remove("on", "left", "right", "center");
  if (window.__vvPointerRearrange || state.villageVoiceDraggedBlock) vvNaturalRestoreCurrentPreview();
  document.querySelectorAll(".voice-drop-preview-moving").forEach(el => el.classList.remove("voice-drop-preview-moving"));
}

function applyVillageVoiceChoiceDrop(choice, explicitDraggedId = "") {
  if (!choice || !state.villageVoiceRearrangeMode) return false;
  const draggedId = explicitDraggedId || state.villageVoicePickedBlock || state.villageVoiceDraggedBlock || "";
  const place = choice.dataset?.placement || "";
  const target = choice.__vvNaturalTarget || (place.startsWith("natural:") ? vvNaturalDecode(place) : null);
  if (!draggedId || !target) return false;
  let moved = false;
  try {
    const form = document.getElementById("villageVoiceForm");
    if (form) {
      try { updateVillageVoiceDraftFromForm(form); }
      catch (formErr) { console.warn("Village Voice form sync skipped during natural rearrange drop", formErr); }
    }
    const draft = currentVillageVoiceDraft();
    const before = normalizeVillageVoiceLayout(draft);
    const rows = vvNaturalRowsAfterMove(draggedId, target);
    moved = JSON.stringify(cleanVillageVoiceLayoutRows(before)) !== JSON.stringify(rows);
    if (moved) setVillageVoiceLayoutAfterDrop(draft, rows);
    else showToast("That block is already in that position.");
  } catch (err) {
    console.error("Village Voice natural rearrange drop failed", err, { draggedId, target });
    showToast("That drop did not work. Try again.");
  } finally {
    window.__vvPointerRearrange = null;
    window.__vvNaturalTargets = [];
    window.__vvNaturalBaseSegments = null;
    state.villageVoiceRearrangeMode = false;
    state.villageVoicePickedBlock = "";
    state.villageVoiceDraggedBlock = "";
    hideVillageVoiceCursorRing();
    document.querySelector("[data-vv-natural-drop-hint]")?.remove();
    document.querySelector("[data-voice-dnd-choice-layer]")?.remove();
  }
  return moved;
}

function clearVillageVoiceDropMarkers(removeChoices = true) {
  document.querySelectorAll(".voice-edit-block.drop-left,.voice-edit-block.drop-right,.voice-edit-block.drop-above,.voice-edit-block.drop-below,.voice-block.drop-left,.voice-block.drop-right,.voice-block.drop-above,.voice-block.drop-below,.voice-layout-slot.drop-left,.voice-layout-slot.drop-right,.voice-layout-slot.drop-above,.voice-layout-slot.drop-below,.voice-drop-preview-moving").forEach(el => el.classList.remove("drop-left", "drop-right", "drop-above", "drop-below", "voice-drop-preview-moving"));
  document.querySelector("[data-vv-natural-drop-hint]")?.remove();
  if (removeChoices) document.querySelector("[data-voice-dnd-choice-layer]")?.remove();
}

function getHomeDropCard(e) {
  const direct = e.target.closest("[data-tool-card]");
  if (direct) return direct;
  const zone = e.target.closest("[data-tool-drop-zone]");
  if (!zone) return null;
  const cards = Array.from(zone.querySelectorAll("[data-tool-card]")).filter(el => !el.classList.contains("dragging"));
  let best = null, bestDistance = Infinity;
  cards.forEach(el => {
    const r = el.getBoundingClientRect();
    const cx = Math.max(r.left, Math.min(e.clientX, r.right));
    const cy = Math.max(r.top, Math.min(e.clientY, r.bottom));
    const d = Math.hypot(e.clientX - cx, e.clientY - cy);
    if (d < bestDistance) { best = el; bestDistance = d; }
  });
  return bestDistance < 240 ? best : null;
}

async function saveVillageVoice(form) {
  const draft = updateVillageVoiceDraftFromForm(form);
  const byId = Object.fromEntries((draft.blocks || []).map(b => [b.id, b]));
  const payload = {
    title: draft.title,
    month: draft.month,
    theme: draft.theme || getSeasonTheme(draft.month),
    coreChampionUid: draft.coreChampionUid,
    headline: draft.headline,
    year: draft.year || new Date().getFullYear(),
    editionLabel: draft.editionLabel,
    footer: draft.footer,
    footerTagline: draft.footerTagline,
    headerFontFamily: draft.headerFontFamily,
    headerTitleSize: draft.headerTitleSize,
    headlineSize: draft.headlineSize,
    footerFontFamily: draft.footerFontFamily,
    footerSize: draft.footerSize,
    blocks: draft.blocks,
    layout: normalizeVillageVoiceLayout(draft),
    message: byId.message?.content || "",
    directorNote: byId.directorNote?.content || "",
    classroomSpotlight: byId.classroomSpotlight?.content || "",
    coreQuote: byId.coreChampion?.content || "",
    importantDates: byId.importantDates?.content || "",
    updatedAt: serverTimestamp(),
    updatedBy: state.session?.uid || ""
  };
  await setDoc(doc(db, "villageVoice", "current"), payload, { merge: true });
  state.villageVoiceDraft = { id: "current", ...payload };
  clearVillageVoiceSessionDraft();
  showToast("Village Voice saved.");
}

function addVillageVoiceBlock() {
  const form = document.getElementById("villageVoiceForm");
  const draft = form ? updateVillageVoiceDraftFromForm(form) : currentVillageVoiceDraft();
  const id = makeVillageVoiceBlockId();
  const block = { id, label: "New Block", title: "New Block", kind: "textarea", placeholder: "Add content here.", content: "", backgroundImageData: "", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() };
  draft.blocks = [...normalizeVillageVoiceBlocks(draft), block];
  draft.layout = [...normalizeVillageVoiceLayout(draft), [id]];
  state.expandedVillageVoiceEditorId = id;
  state.villageVoiceDraft = { ...(state.villageVoiceDraft || {}), ...draft };
  saveVillageVoiceSessionDraft(state.villageVoiceDraft);
  renderVillageVoiceTool();
}

function resetVillageVoiceDraft() {
  if (!confirm("Reset Village Voice back to the default layout? This clears your current unsaved flyer changes.")) return;
  clearVillageVoiceSessionDraft();
  try { localStorage.removeItem(VILLAGE_VOICE_LAYOUT_OVERRIDE_KEY); } catch (err) {}
  const fresh = defaultVillageVoiceDraft();
  state.villageVoiceDraft = fresh;
  state.expandedVillageVoiceEditorId = "";
  saveVillageVoiceSessionDraft(fresh);
  renderVillageVoiceTool();
  showToast("Village Voice reset to the default layout.");
}

function exportVillageVoicePdf() {
  const form = document.getElementById("villageVoiceForm");
  const draft = form ? updateVillageVoiceDraftFromForm(form) : currentVillageVoiceDraft();
  const html = renderVillageVoicePreviewHtml(draft);
  const win = window.open("", "_blank");
  if (!win) { alert("Please allow pop-ups so the PDF export window can open."); return; }
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(node => node.outerHTML).join("\n");
  win.document.write(`<!doctype html><html><head><title>${escapeHtml(draft.title || "Village Voice")}</title>${styles}<style>
    @page { size: letter; margin: 0.25in; }
    body { margin: 0; background: white; }
    .voice-print-wrap { width: 100%; display: flex; justify-content: center; }
    .voice-flyer-preview { width: 7.9in !important; min-height: 10.3in !important; box-shadow: none !important; border-radius: 0 !important; }
    .voice-page-wrap { padding: 0 !important; overflow: visible !important; }
  </style></head><body><div class="voice-print-wrap">${html}</div><script>setTimeout(()=>{ window.print(); }, 500);<\/script></body></html>`);
  win.document.close();
}


function updatePrintableDraftFromForm(kind, form) {
  if (kind === "teacherBio") return updateTeacherBioDraftFromForm(form);
  const draft = currentPrintableDraft(kind);
  draft.title = form.title?.value?.trim() || printableKindLabel(kind);
  draft.subtitle = form.subtitle?.value?.trim() || "";
  draft.classroom = form.classroom?.value?.trim() || "";
  if(kind==="illnessNotice"){draft.noticeSpaceId=form.noticeSpaceId?.value||"";const selected=sharedSpaceRows.find(x=>x.id===draft.noticeSpaceId);draft.noticeSchoolId=selected?.schoolId||"";if(selected)draft.classroom=getSchoolNameById(selected.schoolId)+" / "+selected.path;}
  draft.noticeDate = form.noticeDate?.value || todayIso();
  draft.month = form.month?.value || state.villageVoiceSelectedMonth;
  draft.footer = form.footer?.value?.trim() || "Oak Village Academy";
  draft.headerFontFamily = form.headerFontFamily?.value || draft.headerFontFamily || "serif";
  draft.headerTitleSize = form.headerTitleSize?.value || draft.headerTitleSize || "large";
  draft.footerFontFamily = form.footerFontFamily?.value || draft.footerFontFamily || "sans";
  draft.footerSize = form.footerSize?.value || draft.footerSize || "medium";
  draft.blocks = normalizePrintableBlocks(draft, kind).map(block => ({
    ...block,
    title: form.querySelector(`[data-block-title="${block.id}"]`)?.value?.trim() || block.title || block.label || "New Block",
    content: form.querySelector(`[data-block-content="${block.id}"]`)?.value ?? block.content ?? "",
    backgroundImageData: getLastFormFieldValue(form, `[data-block-bg-data="${block.id}"]`, block.backgroundImageData || ""),
    clipArtImageData: getLastFormFieldValue(form, `[data-block-clip-data="${block.id}"]`, block.clipArtImageData || ""),
    clipArtSize: getLastFormFieldValue(form, `[data-block-clip-size="${block.id}"]`, block.clipArtSize || "small"),
    clipArtPosition: getLastFormFieldValue(form, `[data-block-clip-position="${block.id}"]`, block.clipArtPosition || "top-right"),
    backgroundColor: getLastFormFieldValue(form, `[data-block-bg-color="${block.id}"]`, block.backgroundColor || "#ffffff"),
    textColor: getLastFormFieldValue(form, `[data-block-text-color="${block.id}"]`, block.textColor || "#1f2f2a"),
    borderStyle: getLastFormFieldValue(form, `[data-block-border-style="${block.id}"]`, block.borderStyle || "none"),
    borderColor: getLastFormFieldValue(form, `[data-block-border-color="${block.id}"]`, block.borderColor || "#2f6f63"),
    columnMode: getLastFormFieldValue(form, `[data-block-column-mode="${block.id}"]`, block.columnMode || "auto") || "auto",
    functionType: form.querySelector(`[data-block-function="${block.id}"]`)?.value || block.functionType || "manual",
    textStyle: normalizeVillageVoiceTextStyle({
      fontFamily: form.querySelector(`[data-block-${block.id}-font-family]`)?.value || block.textStyle?.fontFamily,
      titleSize: form.querySelector(`[data-block-${block.id}-title-size]`)?.value || block.textStyle?.titleSize,
      bodySize: form.querySelector(`[data-block-${block.id}-body-size]`)?.value || block.textStyle?.bodySize,
      titleStyle: form.querySelector(`[data-block-${block.id}-title-style]`)?.value || block.textStyle?.titleStyle,
      bodyStyle: form.querySelector(`[data-block-${block.id}-body-style]`)?.value || block.textStyle?.bodyStyle
    })
  }));
  state.printableDrafts = { ...(state.printableDrafts || {}), [kind]: draft };
  return draft;
}

function renderPrintablePreviewOnly(kind) {
  if (kind === "teacherBio") return renderTeacherBioPreviewOnly();
  const form = document.querySelector(`form[data-printable-kind="${kind}"]`);
  const preview = form?.querySelector("[data-printable-preview]");
  if (!form || !preview) return;
  const draft = updatePrintableDraftFromForm(kind, form);
  preview.innerHTML = renderPrintablePreviewHtml(kind, draft);
}

function updateDoorDraftFromForm(form) {
  const draft = {
    ...(state.printableDrafts?.doorReminders || {}),
    title: form.title?.value?.trim() || "Door Reminders",
    month: form.month?.value || state.villageVoiceSelectedMonth,
    customReminders: form.customReminders?.value || "",
    footer: form.footer?.value?.trim() || "Oak Village Academy"
  };
  state.printableDrafts = { ...(state.printableDrafts || {}), doorReminders: draft };
  return draft;
}

function renderDoorPreviewOnly() {
  const form = document.getElementById("doorRemindersForm");
  const preview = form?.querySelector("[data-door-preview]");
  if (!form || !preview) return;
  const draft = updateDoorDraftFromForm(form);
  preview.innerHTML = renderDoorRemindersPreview(draft);
}

async function saveGenericPrintable(kind, form) {
  const draft = updatePrintableDraftFromForm(kind, form);
  await setDoc(doc(db, "printables", kind), { ...draft, updatedAt: serverTimestamp(), updatedBy: state.session?.uid || "" }, { merge: true });
  showToast(`${printableKindLabel(kind)} saved.`);
}

async function saveDoorReminders(form) {
  const draft = updateDoorDraftFromForm(form);
  await setDoc(doc(db, "printables", "doorReminders"), { ...draft, updatedAt: serverTimestamp(), updatedBy: state.session?.uid || "" }, { merge: true });
  showToast("Door Reminders saved.");
}


function addPrintableBlock(kind) {
  if (kind === "teacherBio") return;
  const form = document.querySelector(`form[data-printable-kind="${kind}"]`);
  const draft = form ? updatePrintableDraftFromForm(kind, form) : currentPrintableDraft(kind);
  const id = makePrintableBlockId();
  const block = { id, label: "New Block", title: "New Block", kind: "textarea", placeholder: "Add content here.", content: "", backgroundImageData: "", functionType: "manual", textStyle: defaultVillageVoiceTextStyle() };
  draft.blocks = [...normalizePrintableBlocks(draft, kind), block];
  draft.layout = [...normalizePrintableLayout(draft, kind), [id]];
  state.expandedVillageVoiceEditorId = id;
  state.printableDrafts = { ...(state.printableDrafts || {}), [kind]: draft };
  renderVillageVoiceTool();
}

function printableExportHtml(kind) {
  if (kind === "teacherBio") {
    const form = document.getElementById("teacherBioForm");
    const draft = form ? updateTeacherBioDraftFromForm(form) : currentPrintableDraft("teacherBio");
    return renderTeacherBioPreview(draft);
  }
  const form = document.querySelector(`form[data-printable-kind="${kind}"]`);
  const draft = form ? updatePrintableDraftFromForm(kind, form) : currentPrintableDraft(kind);
  return renderPrintablePreviewHtml(kind, draft);
}

function exportPrintablePdf(kind) {
  const html = printableExportHtml(kind);
  const win = window.open("", "_blank");
  if (!win) { alert("Please allow pop-ups so the PDF export window can open."); return; }
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(node => node.outerHTML).join("\n");
  const isBio = kind === "teacherBio";
  win.document.write(`<!doctype html><html><head><title>${escapeHtml(printableKindLabel(kind))}</title>${styles}<style>
    @page { size: ${isBio ? "4in 6in" : "letter"}; margin: ${isBio ? "0" : "0.15in"}; }
    body { margin: 0; background: white; }
    .voice-print-wrap { width: 100%; display: flex; justify-content: center; }
    .printable-preview-card { box-shadow: none !important; }
  </style></head><body><div class="voice-print-wrap">${html}</div><script>setTimeout(()=>{ window.print(); }, 500);<\/script></body></html>`);
  win.document.close();
}

function exportDoorPdf() {
  const form = document.getElementById("doorRemindersForm");
  const draft = form ? updateDoorDraftFromForm(form) : (state.printableDrafts?.doorReminders || {});
  const html = renderDoorRemindersPreview(draft);
  const win = window.open("", "_blank");
  if (!win) { alert("Please allow pop-ups so the PDF export window can open."); return; }
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(node => node.outerHTML).join("\n");
  win.document.write(`<!doctype html><html><head><title>Door Reminders</title>${styles}<style>@page{size:letter;margin:.25in;}body{margin:0;background:white}.printable-preview-card{box-shadow:none!important;}</style></head><body><div class="voice-print-wrap">${html}</div><script>setTimeout(()=>{ window.print(); }, 500);<\/script></body></html>`);
  win.document.close();
}

async function saveIllnessTemplate() {
  const form = document.getElementById("illnessNoticeForm");
  if (!form) return;
  const draft = updatePrintableDraftFromForm("illnessNotice", form);
  await setDoc(doc(collection(db, "illnessNoticeTemplates")), { ...draft, createdAt: serverTimestamp(), createdBy: state.session?.uid || "" });
  await loadIllnessNoticeTemplates();
  showToast("Reusable illness flyer saved.");
  renderVillageVoiceTool();
}

function loadIllnessTemplate(id) {
  const template = state.illnessNoticeTemplates.find(t => t.id === id);
  if (!template) return;
  state.printableDrafts = { ...(state.printableDrafts || {}), illnessNotice: { ...template, id: "illnessNotice" } };
  renderVillageVoiceTool();
}

async function addImportantDate(form) {
  const schoolId = requiredSchoolFromForm(form);
  const payload = {
    schoolId, schoolIds: [schoolId],
    date: form.date.value,
    description: form.description.value.trim(),
    includeInVillageVoice: !!form.includeInVillageVoice?.checked,
    createdAt: serverTimestamp(),
    createdBy: state.session?.uid || ""
  };
  await setDoc(doc(collection(db, "importantDates")), payload);
  showToast("Important date added.");
}

async function updateImportantDate(form) {
  const id = form.dataset.importantDateId;
  const existing = (state.importantDates || []).find(item => item.id === id);
  if (!id || !existing || existing.autoBirthday) throw new Error("That date cannot be edited here.");
  requireRecordSchoolAccess(existing, { allowLegacy: true });
  const payload = {
    date: form.date.value,
    endDate: form.endDate.value || "",
    dateLabel: form.dateLabel.value.trim(),
    description: form.description.value.trim(),
    details: form.details.value.trim(),
    includeInVillageVoice: !!form.includeInVillageVoice?.checked,
    updatedAt: serverTimestamp(),
    updatedBy: state.session?.uid || ""
  };
  await setDoc(doc(db, "importantDates", id), payload, { merge: true });
  state.editingImportantDateId = "";
  showToast("Important date updated.");
}

async function deleteImportantDate(id) {
  if (!id) return;
  const existing = (state.importantDates || []).find(d => d.id === id);
  requireRecordSchoolAccess(existing, { allowLegacy: true });
  if (!confirm("Delete this important date?")) return;
  await deleteDoc(doc(db, "importantDates", id));
  showToast("Important date deleted.");
}

function normalizeImportantDatesImportPayload(payload) {
  const rawItems = Array.isArray(payload?.items) ? payload.items : Array.isArray(payload?.dates) ? payload.dates : Array.isArray(payload) ? payload : [];
  return rawItems.map(item => ({
    date: item.date || item.startDate || "",
    endDate: item.endDate || "",
    dateLabel: item.dateLabel || item.label || "",
    description: item.description || [item.title, item.details || item.otherImportantInformation].filter(Boolean).join(" — "),
    title: item.title || "",
    details: item.details || item.otherImportantInformation || "",
    includeInVillageVoice: item.includeInVillageVoice !== false
  })).filter(item => item.date && item.description);
}

function importantDateImportId(item) {
  const slug = String(item.title || item.description || "important-date").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "important-date";
  return `calendar_${String(item.date).replace(/[^0-9]/g, "")}_${slug}`;
}

async function importImportantDatesFromPayload(payload) {
  const items = normalizeImportantDatesImportPayload(payload);
  if (!items.length) throw new Error("No important date rows were found in that file.");
  for (const item of items) {
    const id = importantDateImportId(item);
    await setDoc(doc(db, "importantDates", id), {
      date: item.date,
      endDate: item.endDate || "",
      dateLabel: item.dateLabel || "",
      description: item.description || "",
      title: item.title || "",
      details: item.details || "",
      includeInVillageVoice: item.includeInVillageVoice !== false,
      importedFrom: payload?.source || "Important dates import",
      updatedAt: serverTimestamp(),
      updatedBy: state.session?.uid || ""
    }, { merge: true });
  }
  showToast(`Imported ${items.length} important dates.`);
}
async function addCertificate(form) {
  const name = form.name.value.trim();
  if (!name) throw new Error("Certificate name is required.");
  await setDoc(doc(collection(db, "certificates")), { name, active: true, createdAt: serverTimestamp(), createdBy: state.session?.uid || "" });
  showToast("Certificate added.");
}

async function deleteCertificate(id) {
  if (!id) return;
  if (!confirm("Delete this certificate?")) return;
  await updateDoc(doc(db, "certificates", id), { active: false, updatedAt: serverTimestamp() });
  showToast("Certificate deleted.");
}

async function saveWeeklyThemes(form) {
  const themes = {};
  const letterImages = {};
  const dateRanges = {};
  const labels = {};
  const weekOfMonths = {};
  const letterlands = {};
  const seedlingsValues = {};
  const ideasEvents = {};
  const letterlandSpriteTiles = {};
  for (let i = 1; i <= 52; i++) {
    setWeeklyThemeField(themes, i, form.querySelector(`[name="week_${i}"]`)?.value || "");
    const selectedSpriteTile = (state.weeklyThemesDraftTiles || {})[String(i)] || form.querySelector(`[name="letterlandSpriteTile_${i}"]`)?.value || "";
    letterImages[String(i)] = selectedSpriteTile ? "" : ((state.weeklyThemesDraftImages || {})[String(i)] || form.querySelector(`[name="letterImage_${i}"]`)?.value || "");
    setWeeklyThemeField(dateRanges, i, form.querySelector(`[name="dateRange_${i}"]`)?.value || "");
    setWeeklyThemeField(labels, i, form.querySelector(`[name="label_${i}"]`)?.value || "");
    setWeeklyThemeField(weekOfMonths, i, form.querySelector(`[name="weekOfMonth_${i}"]`)?.value || "");
    setWeeklyThemeField(letterlands, i, form.querySelector(`[name="letterland_${i}"]`)?.value || "");
    setWeeklyThemeField(seedlingsValues, i, form.querySelector(`[name="seedlingsValue_${i}"]`)?.value || "");
    setWeeklyThemeField(ideasEvents, i, form.querySelector(`[name="ideasEvents_${i}"]`)?.value || "");
    setWeeklyThemeField(letterlandSpriteTiles, i, selectedSpriteTile);
  }
  await setDoc(doc(db, "weeklyThemes", "current"), {
    startingDate: form.startingDate.value || "",
    themes,
    letterImages,
    dateRanges,
    labels,
    weekOfMonths,
    letterlands,
    seedlingsValues,
    ideasEvents,
    letterlandSpriteSheet: await getLetterlandSpriteSheetRefForSave(form),
    letterlandSpriteRows: form.letterlandSpriteRows?.value || "5",
    letterlandSpriteCols: form.letterlandSpriteCols?.value || "6",
    letterlandSpriteWidth: form.letterlandSpriteWidth?.value || "",
    letterlandSpriteHeight: form.letterlandSpriteHeight?.value || "",
    letterlandSpriteMarginX: form.letterlandSpriteMarginX?.value || "0",
    letterlandSpriteMarginY: form.letterlandSpriteMarginY?.value || "0",
    letterlandSpriteGapX: form.letterlandSpriteGapX?.value || "0",
    letterlandSpriteGapY: form.letterlandSpriteGapY?.value || "0",
    letterlandSpriteCellW: form.letterlandSpriteCellW?.value || "",
    letterlandSpriteCellH: form.letterlandSpriteCellH?.value || "",
    letterlandSpriteTiles,
    updatedAt: serverTimestamp(),
    updatedBy: state.session?.uid || ""
  }, { merge: true });
  state.weeklyThemesDraftImages = {};
  state.weeklyThemesDraftTiles = {};
  showToast("Weekly themes saved.");
}

function applyWeeklyThemeImportToForm(form, payload) {
  const weeks = normalizeCurriculumImportPayload(payload);
  if (!weeks.length) throw new Error("No weekly theme rows were found in that file.");
  if (payload?.startingDate && form.startingDate) form.startingDate.value = payload.startingDate;
  weeks.forEach(item => {
    const i = item.weekNumber;
    if (form[`week_${i}`]) form[`week_${i}`].value = item.theme || "";
    if (form[`dateRange_${i}`]) form[`dateRange_${i}`].value = item.dateRange || "";
    if (form[`label_${i}`]) form[`label_${i}`].value = item.label || "";
    if (form[`weekOfMonth_${i}`]) form[`weekOfMonth_${i}`].value = item.weekOfMonth || "";
    if (form[`letterland_${i}`]) form[`letterland_${i}`].value = item.letterland || "";
    if (form[`seedlingsValue_${i}`]) form[`seedlingsValue_${i}`].value = item.seedlingsValue || "";
    if (form[`ideasEvents_${i}`]) form[`ideasEvents_${i}`].value = item.ideasEvents || "";
    const card = form[`week_${i}`]?.closest(".weekly-theme-card");
    const title = card?.querySelector(".weekly-theme-card-head strong");
    if (title && item.label) title.textContent = item.label;
  });
  showToast(`Imported ${weeks.length} weekly themes. Click Save Weekly Themes to publish.`);
}




async function updateSelfProfile(form) {
  if (!state.session?.uid) throw new Error("No user is logged in.");
  const section = form.dataset.profileSection || state.modal?.section || "details";
  const payload = { updatedAt: serverTimestamp() };
  if (section === "education") {
    const educationList = collectEducationEntries(form);
    payload.educationList = educationList;
    payload.education = educationList.map(educationDisplayText).join("; ");
  } else if (section === "story") {
    payload.whyEarlyEducation = form.whyEarlyEducation?.value?.trim() || "";
  } else if (section === "likes") {
    payload.whatILike = collectWhatILike(form);
  } else if (section === "photo") {
    const cropUser = state.modal?.user || {};
    const photo = cropUser.rawProfileImageData
      ? await cropProfileImageToSquare(cropUser.rawProfileImageData, cropUser.cropZoom ?? 1.2, cropUser.cropX ?? 50, cropUser.cropY ?? 50)
      : cropUser.profileImageData;
    if (!photo || photo === state.session.profileImageData) throw new Error("Choose a new photo first.");
    payload.profileImageData = photo;
  } else if (section === "usedName" || section === "details") {
    payload.usedName = form.usedName?.value?.trim() || "";
  } else if (section === "birthday") {
    payload.birthday = collectBirthdayFromForm(form);
  } else if (section === "earlyEducationStart") {
    payload.earlyEducationStart = form.earlyEducationStart?.value?.trim() || "";
  }
  const wasOnboarding = isOnboardingRequired(state.session);
  await updateDoc(doc(db, "users", state.session.uid), payload);
  state.session = await readUser(state.session.uid);
  state.users = state.users.map(u => u.uid === state.session.uid ? { ...u, ...state.session } : u);
  state.modal = null;
  if (wasOnboarding && isOnboardingComplete(state.session)) {
    await updateDoc(doc(db, "users", state.session.uid), { onboardingRequired: false, pinResetRequired: false, updatedAt: serverTimestamp() });
    state.session = await readUser(state.session.uid);
    state.users = state.users.map(u => u.uid === state.session.uid ? { ...u, ...state.session } : u);
    showToast("Onboarding complete.");
    renderHome();
    return;
  }
  showToast("Profile updated.");
  if (wasOnboarding) renderProfileHome(); else renderCurrentView();
}




function renderOnboardingPage() {
  state.currentView = "onboarding";
  const u = state.session || {};
  const done = u.onboardingPrototypeSteps || [];
  if(done.length===5 && !state.obReviewProfile){renderScheduleOnboarding();return;}
  const step = Math.max(0,Math.min(Number(state.onboardingStep ?? 0),4));
  const extra = u.onboardingWelcome || {};
  const input = (name,label,value="") => `<label>${label}<input name="${name}" maxlength="160" value="${escapeHtml(value)}"></label>`;
  const schools = (u.schoolIds || []).map(id=>state.schools.find(s=>s.id===id)?.name || id).join(", ");
  let body = "";
  if(step===0) body = `${input("firstName","First name",u.firstName)}${input("lastName","Last name",u.lastName)}${input("usedName","Preferred name",u.usedName)}<p class="helper">Leadership assigns your school, role and employee ID.</p><div class="card"><strong>School:</strong> ${escapeHtml(schools||"Awaiting assignment")}<br><strong>Position:</strong> ${escapeHtml(u.teamPosition||"Awaiting assignment")}</div>${u.pinResetRequired?'<label>New login PIN<input name="newPin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label>':''}`;
  if(step===1) body = `${input("title","Preferred title (optional)",extra.title)}<label>Uniform shirt size<select name="shirtSize"><option value="">Prefer not to answer</option>${["S","M","L","XL","XXL","Other"].map(x=>`<option ${extra.shirtSize===x?'selected':''}>${x}</option>`).join('')}</select></label>${input("origin","General area you are from (optional; no address)",extra.origin)}<label>Familiar with the local area?<select name="localFamiliarity">${["","Yes","No"].map(x=>`<option value="${x}" ${extra.localFamiliarity===x?'selected':''}>${x||'Prefer not to answer'}</option>`).join('')}</select></label>${input("excited","What excites you about this position?",extra.excited)}`;
  if(step===2) body = `${renderEducationBuilder(u)}${input("earlyEducationStart","Year you started in early childhood education",u.earlyEducationStart)}${input("whyEarlyEducation","Why did you choose early education?",u.whyEarlyEducation)}${input("typicalDay","What does a typical day in your classroom look like?",extra.typicalDay)}`;
  if(step===3) body = `<p class="helper">Optional gift preferences. Do not enter allergies, health information or personal contact details.</p>${renderWhatILikeFields(u)}`;
  if(step===4) body = `<p>Review your onboarding progress. The sample paperwork below can be printed with your name already filled in. Sensitive fields and signatures remain blank.</p><div class="card"><h3>Prototype paperwork</h3><p>Welcome Wagon · Staff Bio · Emergency Information · Team Safety Contract</p><button type="button" class="secondary" data-prototype-print>Print sample paperwork</button><p class="helper">Sample layouts only; not official forms or signed agreements.</p></div><p class="helper">The next section contains the actual 15-day OVA training schedule. Official form generation and individual checklist transcription remain pending.</p>`;
  $app.innerHTML = pageShell(`<section class="onboarding-page onboarding-slider-page"><div class="card onboarding-hero-card"><p class="eyebrow">Prototype onboarding · Step ${step+1} of 5</p><h1>Welcome to OVA!</h1><p>${done.length} of 5 steps saved. You can return to saved steps.</p><progress max="5" value="${done.length}" style="width:100%"></progress><p class="helper">Do not enter sensitive information. Use fictional details for testing.</p></div><div class="onboarding-slide-dots">${ONBOARDING_STEPS.map((label,i)=>`<button type="button" class="${i===step?'active':done.includes(i)?'done':''}" data-onboarding-go-step="${i}" ${i>step&&!done.includes(i)?'disabled':''}>${done.includes(i)?'✓':i+1} ${label}</button>`).join('')}</div><form class="card onboarding-step-card" id="onboardingStepForm" data-onboarding-step="${step}"><h2>${ONBOARDING_STEPS[step]}</h2>${body}${modalErrorHtml()}<div class="actions">${step?'<button type="button" class="secondary" data-onboarding-prev>Back</button>':''}<button>${step===4?'Continue to training schedule':'Save & Continue'}</button></div></form></section>${state.modal?renderModal():''}${state.toast?`<div class="toast">${state.toast}</div>`:''}`);
}
async function saveOnboardingStep(form) {
  const u=state.session; if(!u?.uid) throw new Error("Sign in first.");
  const step=Number(form.dataset.onboardingStep);
  const val=n=>String(form.elements.namedItem(n)?.value||"").trim().slice(0,160);
  const done=[...new Set([...(u.onboardingPrototypeSteps||[]),step])];
  const payload={updatedAt:serverTimestamp(),onboardingPrototypeSteps:done};
  if(step===0){const firstName=val('firstName'),lastName=val('lastName');if(!firstName||!lastName)throw new Error('First and last name are required.');Object.assign(payload,{firstName,lastName,usedName:val('usedName')||firstName,displayName:`${firstName} ${lastName[0]}.`});if(u.pinResetRequired){const pin=val('newPin');if(!/^\d{4}$/.test(pin)||pin==='0000')throw new Error('Choose a four-digit PIN other than 0000.');Object.assign(payload,{pin,pinResetRequired:false});}}
  if(step===1) payload.onboardingWelcome={...(u.onboardingWelcome||{}),title:val('title'),shirtSize:val('shirtSize'),origin:val('origin'),localFamiliarity:val('localFamiliarity'),excited:val('excited')};
  if(step===2){payload.educationList=collectEducationEntries(form);payload.education=payload.educationList.map(educationDisplayText).join('; ');payload.earlyEducationStart=val('earlyEducationStart');payload.whyEarlyEducation=val('whyEarlyEducation');payload.onboardingWelcome={...(u.onboardingWelcome||{}),typicalDay:val('typicalDay')};}
  if(step===3) payload.whatILike=collectWhatILike(form);
  if(step===4){if(done.length!==5)throw new Error('Complete all earlier steps first.');payload.onboardingRequired=true;payload.pinResetRequired=false;}
  await updateDoc(doc(db,'users',u.uid),payload);state.session=await readUser(u.uid);state.users=state.users.map(x=>x.uid===u.uid?state.session:x);
  if(step<4){state.onboardingStep=step+1;renderOnboardingPage();return;}
  state.onboardingStep=0;state.obReviewProfile=false;state.modal=null;renderOnboardingPage();
}
function scheduleTasks(){return OVA_SCHEDULE.flatMap(d=>d.tasks.filter(t=>!t.breakOnly));}
function scheduleText(text){return escapeHtml(text).replace(/https?:\/\/[^\s<]+/g, url=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`).replace(/\n/g,"<br>");}
function scheduleCount(u){return scheduleTasks().filter(t=>u.onboardingScheduleProgress?.[t.id]).length;}
function renderScheduleOnboarding(){
 state.currentView="onboarding";
 const u=state.session, progress=u.onboardingScheduleProgress||{}, total=scheduleTasks().length, count=scheduleCount(u);
 const day=OVA_SCHEDULE.find(d=>d.day===state.onboardingDay)||OVA_SCHEDULE.find(d=>d.tasks.some(t=>!t.breakOnly&&!progress[t.id]))||OVA_SCHEDULE[0];
 state.onboardingDay=day.day;
 $app.innerHTML=pageShell(`<section class="onboarding-page"><div class="card"><p class="eyebrow">OVA · Three-week onboarding</p><h1>Your training schedule</h1><p>${count} of ${total} scheduled activities marked complete</p><progress style="width:100%" max="${total}" value="${count}"></progress><p class="helper">Source: OVA Onboarding Schedule, 11/16/2026. Open each activity to review materials, complete checks, and join shared sessions. Prototype only; official paperwork remains offline. Never enter credentials, medical or payroll details here.</p><button class="secondary" data-ob-profile-review>Review onboarding questionnaire</button></div><div class="ob-day-grid">${OVA_SCHEDULE.map(d=>{const tasks=d.tasks.filter(t=>!t.breakOnly);return `<button class="${d.day===day.day?'':'secondary'}" data-ob-day="${d.day}">Day ${d.day}<small>${tasks.filter(t=>progress[t.id]).length}/${tasks.length}</small></button>`}).join('')}</div><div class="card"><h2>Week ${Math.ceil(day.day/5)} · Day ${day.day}</h2>${day.tasks.map(t=>`<article class="ob-task"><div class="ob-task-top"><strong>${escapeHtml(t.time)}</strong><span>${t.breakOnly?'Scheduled break':progress[t.id]?'✓ Complete':'Not complete'}</span></div><div class="ob-instructions">${scheduleText(t.text)}</div>${t.breakOnly?'':`<button class="${progress[t.id]?'secondary':''}" data-ob-task="${t.id}">${progress[t.id]?'Review activity':'Start Activity'}</button>`}</article>`).join('')}<div class="actions">${day.day>1?`<button class="secondary" data-ob-day="${day.day-1}">Previous day</button>`:''}${day.day<15?`<button data-ob-day="${day.day+1}">Next day</button>`:''}</div></div><div class="card"><h3>Finish onboarding</h3><p>${count===total?'All scheduled activities are marked complete. This is not official clearance.':'Finish all scheduled activities first.'}</p><button data-finish-onboarding ${count!==total?'disabled':''}>Finish test onboarding</button></div></section>${state.modal?renderModal():''}`);
}
async function toggleScheduleTask(id){
 const uid=state.session.uid; if(!scheduleTasks().some(t=>t.id===id))return;
 const fresh=await readUser(uid);const progress={...(fresh.onboardingScheduleProgress||{})};if(progress[id])delete progress[id];else progress[id]=new Date().toISOString();
 await updateDoc(doc(db,"users",uid),{onboardingScheduleProgress:progress,updatedAt:serverTimestamp()});state.session=await readUser(uid);state.users=state.users.map(x=>x.uid===uid?state.session:x);renderScheduleOnboarding();
}
function printPrototypeOnboarding(){
 const u=state.session||{}, w=u.onboardingWelcome||{}, esc=escapeHtml, name=esc([u.firstName,u.lastName].filter(Boolean).join(' '));
 const html=`<h1>Welcome Wagon — SAMPLE</h1><p>Team member: ${name}</p><p>Preferred name: ${esc(u.usedName||'')}</p><p>Shirt size: ${esc(w.shirtSize||'')}</p><p>Mentor: __________________</p><h1>Staff Bio — SAMPLE</h1><p>Name: ${name}</p><p>Education: ${esc(u.education||'')}</p><p>Why childcare: ${esc(u.whyEarlyEducation||'')}</p><p>Typical day: ${esc(w.typicalDay||'')}</p><h1>Emergency Information — SAMPLE</h1><p>Name: ${name}</p><p>Address: _________________________________</p><p>Phone: __________________ Email: __________________</p><p>Emergency contact: _________________________________</p><h1>Team Safety Contract — SAMPLE</h1><p>Printed name: ${name}</p><p>Signature: __________________ Date: __________</p><p>Prototype only — not the official OVA forms.</p>`;
 const frame=document.createElement('iframe');frame.style.cssText='position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';document.body.append(frame);frame.contentDocument.open();frame.contentDocument.write(`<html><head><title>OVA prototype paperwork</title><style>body{font:16px Arial;padding:30px}h1{font-size:22px;margin-top:28px}p{margin:18px 0}</style></head><body>${html}</body></html>`);frame.contentDocument.close();frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);
}
async function completeOnboardingIfReady() {
  const fresh = await readUser(state.session.uid);
  state.session = fresh;
  if (!isOnboardingComplete(fresh)) {
    showToast("Finish the missing onboarding items first.");
    renderOnboardingPage();
    return;
  }
  await updateDoc(doc(db, "users", fresh.uid), { onboardingRequired: false, pinResetRequired: false, updatedAt: serverTimestamp() });
  state.session = await readUser(fresh.uid);
  state.modal=(state.session.passwordRequired||roleRequiresPassword(getPrimaryRole(state.session)))&&!state.session.passwordSet?{type:"forcePasswordSetup"}:null;
  showToast("Onboarding complete.");
  renderHome();
}

function renderProfileHome() {
  state.currentView = "profile";
  const u = state.session || {};
  const displayName = makeDisplayName(u);
  const schools = (u.schoolIds || (u.schoolId ? [u.schoolId] : []))
    .map(id => state.schools.find(s => s.id === id)?.name || state.schools.find(s => s.id === id)?.schoolName || id)
    .filter(Boolean);
  const education = normalizeEducationList(u.educationList || u.education);
  const eduHtml = education.length
    ? education.map(ed => `<div class="profile-mini-row"><strong>${escapeHtml(educationDisplayText(ed) || "Education")}</strong><span>${escapeHtml(ed.certificate || ed.field || "")}</span></div>`).join("")
    : `<p class="empty">No education added yet.</p>`;

  $app.innerHTML = pageShell(`
    <section class="profile-homepage profile-v2" aria-label="My profile">
      <div class="profile-v2-topline"><div><p class="profile-v2-kicker">TEAM DIRECTORY / MY PROFILE</p><h1>My profile</h1></div><button type="button" class="secondary small" data-action="home">Back to dashboard</button></div>
      <div class="profile-v2-layout">
        <aside class="profile-v2-identity card">
          <div class="profile-v2-portrait">${u.profileImageData ? `<img src="${u.profileImageData}" alt="${escapeHtml(displayName)}" />` : `<span>${escapeHtml((u.firstName || "?").slice(0,1))}</span>`}</div>
          <div class="profile-v2-person"><h2>${escapeHtml(displayName)}</h2><p>${escapeHtml(u.teamPosition || "Team member")}</p></div>
          <div class="profile-v2-status"><span class="profile-v2-dot"></span> Team profile</div>
          <div class="profile-v2-side-section"><h3>ROLE</h3><div class="profile-chip-row"><span>${escapeHtml(getPrimaryRole(u) || "Staff")}</span></div></div>
          <div class="profile-v2-side-section"><h3>SCHOOL${schools.length === 1 ? "" : "S"}</h3><div class="profile-chip-row">${schools.length ? schools.map(school => `<span>${escapeHtml(school)}</span>`).join("") : `<span>Not assigned</span>`}</div></div>
          <button type="button" class="profile-v2-edit-button" data-open-self-profile-editor data-profile-section="photo">Change profile photo</button>
        </aside>
        <div class="profile-v2-main">
          <div class="profile-v2-intro"><div><p class="profile-v2-kicker">ABOUT</p><h2>Profile information</h2><p>Information you share with your school team.</p></div></div>
          ${isOnboardingRequired(u) ? `<div class="card onboarding-profile-progress"><div class="tool-heading-row"><div><p class="eyebrow">Onboarding</p><h2>Finish setting up your profile</h2><p class="helper">Complete the sections below to finish onboarding.</p></div><button type="button" class="secondary small" data-action="onboarding">Continue onboarding</button></div>${getOnboardingStatusHtml(u)}</div>` : ""}
          <article class="profile-v2-section"><div class="profile-v2-section-head"><div><span class="profile-v2-section-index">01</span><h3>Personal details</h3></div><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="usedName">Edit</button></div><dl class="profile-v2-facts"><div><dt>Preferred name</dt><dd>${escapeHtml(u.usedName || "Not set")}</dd><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="usedName">Edit</button></div><div><dt>Birthday</dt><dd>${escapeHtml(u.birthday || "Not set")}</dd><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="birthday">Edit</button></div><div><dt>Early education start</dt><dd>${escapeHtml(u.earlyEducationStart || "Not set")}</dd><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="earlyEducationStart">Edit</button></div></dl></article>
          <article class="profile-v2-section"><div class="profile-v2-section-head"><div><span class="profile-v2-section-index">02</span><h3>Education</h3></div><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="education">Edit</button></div><div class="profile-v2-education">${eduHtml}</div></article>
          <article class="profile-v2-section"><div class="profile-v2-section-head"><div><span class="profile-v2-section-index">03</span><h3>Why I chose early education</h3></div><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="story">Edit</button></div><p class="profile-long-text">${escapeHtml(u.whyEarlyEducation || "Share your story with your team.")}</p></article>
          <article class="profile-v2-section"><div class="profile-v2-section-head"><div><span class="profile-v2-section-index">04</span><h3>What I like</h3></div><button type="button" class="secondary small" data-open-self-profile-editor data-profile-section="likes">Edit</button></div>${renderWhatILikeDisplay(u)}</article>
        </div>
      </div>
    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}

function renderBrandingSettingsTab() {
  const logo = state.appSettings?.ovaLogoData || "";
  return `
    <form id="brandingSettingsForm" class="card subtle-card branding-settings-form">
      <h3>OVA Logo</h3>
      <p class="helper">This logo will replace the VV mark on the main page and printables like Village Voice and Teacher Bio.</p>
      <div class="branding-logo-row">
        ${logo ? `<img class="branding-logo-preview" src="${logo}" alt="OVA logo preview" />` : `<div class="branding-logo-preview empty">OVA</div>`}
        <label>Upload OVA Logo
          <input type="file" accept="image/*" data-branding-logo-input />
          <input type="hidden" name="ovaLogoData" value="${logo}" />
        </label>
      </div>
      <div class="actions"><button type="submit">Save Branding</button>${logo ? `<button type="button" class="secondary" data-clear-branding-logo>Remove Logo</button>` : ""}</div>
    </form>`;
}

async function saveCampusCareLocation(form) {
  const subs = String(form.sublocations.value || "").split(/\n|,/).map(x=>x.trim()).filter(Boolean);
  const id = form.locationId?.value || doc(collection(db, "campusCareLocations")).id;
  await setDoc(doc(db, "campusCareLocations", id), { building: form.building.value.trim(), sublocations: subs, active: true, updatedAt: serverTimestamp(), createdAt: serverTimestamp() }, { merge: true });
  state.modal = null; await loadCampusCaresAdmin(); showToast("Campus Cares location saved.");
}
async function saveCampusCareStatus(form) {
  const id = form.statusId?.value || doc(collection(db, "campusCareStatuses")).id;
  await setDoc(doc(db, "campusCareStatuses", id), { name: form.name.value.trim(), color: form.color.value || "#fff7cc", sortOrder: Number(form.sortOrder?.value || 0), active: true, updatedAt: serverTimestamp(), createdAt: serverTimestamp() }, { merge: true });
  state.modal = null; await loadCampusCaresAdmin(); showToast("Campus Cares status saved.");
}
async function hideCampusCareLocation(id){ await updateDoc(doc(db,"campusCareLocations",id), { active:false, updatedAt:serverTimestamp() }); await loadCampusCaresAdmin(); }
async function hideCampusCareStatus(id){ await updateDoc(doc(db,"campusCareStatuses",id), { active:false, updatedAt:serverTimestamp() }); await loadCampusCaresAdmin(); }
async function submitCampusCareRequest(form) {
  const loc = state.campusCareLocations.find(l=>l.id===(form.buildingId?.value||""));
  const schoolId = requiredSchoolFromForm(form);
  const schoolIds = [schoolId];
  const taskRef = doc(collection(db,"campusCareTasks"));
  const taskPayload = {
    usedName: form.usedName.value.trim(), submittedByUid: state.session.uid, submittedByName: getUserUsedName(state.session),
    schoolId, schoolIds, buildingId: form.buildingId?.value||"", buildingName: loc?.building || "", sublocation: form.sublocation?.value||"", ...sharedCampusPayload(form,schoolId),
    taskNeeded: form.taskNeeded.value.trim(), additionalInfo: form.additionalInfo.value.trim(),
    statusId: "", statusName: "", statusColor: "",
    assignedToUids: [], assignedToNames: [], leaderNotes: [], statusUpdates: [], active:true, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
  await setDoc(taskRef, taskPayload);
  await createNotificationsForUsers(usersAllowedForNotification("campusSchoolSubmitted", schoolIds).filter(u=>u.uid!==state.session.uid), {
    title: "New Campus Cares request",
    body: `${getUserUsedName(state.session)} submitted: ${taskPayload.taskNeeded}`,
    tool: "campusCares", targetTab: "all", schoolIds, taskId: taskRef.id
  });
  await loadCampusCareTasks(); state.modal=null; state.campusCaresTab = "submitted"; renderCampusCaresTool(); showToast("Campus Cares request submitted.");
}
async function updateCampusTaskStatus(taskId, statusId) {
  const task = state.campusCareTasks.find(t=>t.id===taskId);
  if (!task) throw new Error("Campus Cares request not found.");
  requireRecordActiveSchool(task);
  const s = getCampusStatus(statusId);
  await updateDoc(doc(db,"campusCareTasks",taskId), { statusId, statusName:s.name, statusColor:s.color, updatedAt: serverTimestamp() });
  if (task?.submittedByUid && task.submittedByUid !== state.session.uid) {
    const requester = state.users.find(u=>u.uid===task.submittedByUid);
    if (requester && notificationAllowedForUser(requester,"campusOwnStatus") && notificationSettingEnabled(requester,"campusOwnStatus")) {
      await createNotificationsForUsers([requester], { title:"Campus Cares status updated", body:`${task.taskNeeded || "Your request"}: ${s.name || "No status"}`, tool:"campusCares", targetTab:"submitted", schoolIds: campusTaskSchoolIds(task), taskId });
    }
  }
  await loadCampusCareTasks(); renderCampusCaresTool();
}
async function assignCampusTask(taskId, form) {
  const task = state.campusCareTasks.find(t=>t.id===taskId);
  if (!task) throw new Error("Campus Cares request not found.");
  requireRecordActiveSchool(task);
  const assignedToUids = Array.from(form.querySelectorAll('input[name="assignedToUids"]:checked')).map(i=>i.value);
  const names = assignedToUids.map(uid => getUserUsedName(state.users.find(u=>u.uid===uid))).filter(Boolean);
  await updateDoc(doc(db,"campusCareTasks",taskId), { assignedToUids, assignedToNames:names, updatedAt: serverTimestamp() });
  const previous = new Set(task?.assignedToUids || []);
  const newlyAssigned = assignedToUids.filter(uid => !previous.has(uid)).map(uid => state.users.find(u=>u.uid===uid));
  await createNotificationsForUsers(newlyAssigned.filter(u=>notificationAllowedForUser(u,"campusAssigned") && notificationSettingEnabled(u,"campusAssigned")), {
    title:"Campus Cares task assigned",
    body:`You were assigned: ${task?.taskNeeded || "Campus Cares task"}`,
    tool:"campusCares", targetTab:"assigned", schoolIds: campusTaskSchoolIds(task), taskId
  });
  state.modal=null; await loadCampusCareTasks(); renderCampusCaresTool(); showToast("Assignment saved.");
}
async function saveCampusTaskNote(form) {
  const task = state.campusCareTasks.find(t=>t.id===form.taskId.value); if (!task) return;
  requireRecordActiveSchool(task);
  const now = new Date().toISOString();
  const leaderNotes = [...(task.leaderNotes||[])];
  const statusUpdates = [...(task.statusUpdates||[])];
  const leaderText = form.leaderNote?.value?.trim() || "";
  const statusText = form.statusUpdate?.value?.trim() || "";
  if (leaderText) leaderNotes.push({ text: leaderText, byUid: state.session.uid, byName: getUserUsedName(state.session), at: now });
  const nextStatusUpdates = statusText ? [{ text: statusText, byUid: state.session.uid, byName: getUserUsedName(state.session), at: now }] : statusUpdates;
  await updateDoc(doc(db,"campusCareTasks",task.id), { leaderNotes, statusUpdates: nextStatusUpdates, updatedAt: serverTimestamp() });
  const schoolIds = campusTaskSchoolIds(task);
  if (statusText && task.submittedByUid !== state.session.uid) {
    const requester = state.users.find(u=>u.uid===task.submittedByUid);
    if (requester && notificationAllowedForUser(requester,"campusOwnStatus") && notificationSettingEnabled(requester,"campusOwnStatus")) {
      await createNotificationsForUsers([requester], { title:"Campus Cares status update", body:statusText.slice(0,120), tool:"campusCares", targetTab:"submitted", schoolIds, taskId:task.id });
    }
  }
  if (leaderText) {
    const watchers = usersAllowedForNotification("campusNotes", schoolIds).filter(u=>u.uid!==state.session.uid);
    await createNotificationsForUsers(watchers, { title:"Campus Cares note added", body:leaderText.slice(0,120), tool:"campusCares", targetTab:"all", schoolIds, taskId:task.id });
  }
  await loadCampusCareTasks();
  const updatedTask = state.campusCareTasks.find(t=>t.id===task.id);
  state.modal = { type:"campusCareNotes", task: updatedTask };
  renderCampusCaresTool();
  showToast(statusText ? "Status update saved." : "Leader note added.");
}

async function completeNukeCampusCareRequests(password) {
  if (!password) { state.modal = { ...state.modal, error: "Enter your password to delete Campus Cares requests." }; renderCurrentView(); return; }
  await signInWithEmailAndPassword(auth, state.session.fakeEmail, password);
  const snap = await getDocs(collection(db, "campusCareTasks"));
  const targetSchool = activeSchoolContext();
  if (!targetSchool) throw new Error('Select a school before deleting requests.');
  const scoped = snap.docs.filter(d => recordSchoolIds(d.data()).includes(targetSchool));
  await Promise.all(scoped.map(d => deleteDoc(doc(db, "campusCareTasks", d.id))));
  state.campusCareTasks = [];
  state.modal = null;
  await loadCampusCareTasks();
  showToast(`Deleted ${scoped.length} Campus Cares request${scoped.length === 1 ? "" : "s"} for ${getSchoolNameById(targetSchool)}.`);
  renderSystemAdmin();
}

const DISCUSSION_IMAGE_MAX_COUNT = 5;
const DISCUSSION_IMAGE_MAX_BYTES = 180000;
const discussionImageCache = new Map();
async function compressDiscussionImage(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280/bitmap.width, 720/bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width*scale));
    canvas.height = Math.max(1, Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for (const quality of [0.72,0.6,0.48,0.35]) {
      const data = canvas.toDataURL('image/jpeg',quality);
      if (Math.ceil(data.length*3/4) <= DISCUSSION_IMAGE_MAX_BYTES) return data;
    }
    throw new Error('Image is still too large after compression. Try a different photo.');
  } finally { bitmap.close(); }
}
async function loadDiscussionImages(d) {
  if (!d) return;
  const ids = (d.imageIds||[]).slice(0,DISCUSSION_IMAGE_MAX_COUNT);
  const pending = ids.filter(id=>!discussionImageCache.has(id));
  await Promise.all(pending.map(async id=>{
    const snap=await getDoc(doc(db,'campusDiscussionImages',id));
    if(snap.exists()) discussionImageCache.set(id,snap.data().dataUrl);
  }));
}
// Live camera capture shared by discussions and the App Camera tool.
// File inputs with capture=environment are only hints and open a file picker on many desktops.
let vvLiveCameraStream = null;
function closeVvLiveCamera() {
  const overlay = document.getElementById('vv-live-camera-overlay');
  if (vvLiveCameraStream) vvLiveCameraStream.getTracks().forEach(track => track.stop());
  vvLiveCameraStream = null;
  overlay?.remove();
}
async function openVvLiveCamera(destination) {
  closeVvLiveCamera();
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
    showToast('Live camera requires HTTPS or localhost and a browser with camera support.');
    return;
  }
  const overlay = document.createElement('div');
  overlay.id = 'vv-live-camera-overlay';
  overlay.className = 'vv-live-camera-overlay';
  overlay.innerHTML = `<section class="vv-live-camera-dialog" role="dialog" aria-modal="true" aria-label="Take a photo"><header><h3>Take a Photo</h3><button type="button" class="secondary" data-vv-camera-close>✕ Close</button></header><video autoplay playsinline muted aria-label="Live camera preview"></video><p class="helper" data-vv-camera-status>Connecting to camera…</p><div class="vv-live-camera-actions"><button type="button" data-vv-camera-capture disabled>📷 Capture Photo</button><button type="button" class="secondary" data-vv-camera-switch hidden>Switch Camera</button><label class="vv-camera-continuous"><input type="checkbox" data-vv-camera-continuous> Continuous mode</label></div></section>`;
  document.body.appendChild(overlay);
  const video = overlay.querySelector('video');
  const status = overlay.querySelector('[data-vv-camera-status]');
  const capture = overlay.querySelector('[data-vv-camera-capture]');
  let facing = 'environment';
  const connect = async () => {
    if (vvLiveCameraStream) vvLiveCameraStream.getTracks().forEach(t => t.stop());
    vvLiveCameraStream = null;
    capture.disabled = true;
    try {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing}},audio:false}); }
      catch (err) { if (err.name === 'OverconstrainedError') stream = await navigator.mediaDevices.getUserMedia({video:true,audio:false}); else throw err; }
      if (!overlay.isConnected) { stream.getTracks().forEach(t=>t.stop()); return; }
      vvLiveCameraStream = stream;
      video.srcObject = stream;
      await video.play();
      status.textContent = 'Position your camera, then capture.';
      capture.disabled = false;
      overlay.querySelector('[data-vv-camera-switch]').hidden = false;
    } catch (err) {
      console.error('Camera access failed:',err);
      status.textContent = err.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in your browser and try again.' : 'Camera unavailable. Check that a camera is connected and not in use by another application.';
    }
  };
  overlay.querySelector('[data-vv-camera-close]').addEventListener('click', closeVvLiveCamera);
  overlay.querySelector('[data-vv-camera-switch]').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; connect(); });
  capture.addEventListener('click', async () => {
    if (!video.videoWidth || !video.videoHeight) { status.textContent='Waiting for camera video…'; return; }
    capture.disabled=true;
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1280/video.videoWidth,720/video.videoHeight);
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.78));
    if (!blob) { status.textContent='Could not capture image. Try again.';capture.disabled=false;return; }
    const file=new File([blob],`camera-${Date.now()}.jpg`,{type:'image/jpeg'});
    const continuous=overlay.querySelector('[data-vv-camera-continuous]').checked;
    if(!continuous)closeVvLiveCamera();
    try {
      status.textContent='Saving captured photo…';
      showAppLoading('Saving captured photo…');
      if (destination==='gallery') {
        const form=document.getElementById('appGalleryUploadForm');
        if (!form) throw Error('Gallery form is no longer available.');
        const transfer=new DataTransfer();transfer.items.add(file);
        form.elements.namedItem('camera').files=transfer.files;
        await saveAppGalleryPhotos(form);
      } else {
        const form=document.getElementById('campusDiscussionImagesForm');
        if (!form) throw Error('Discussion is no longer open.');
        const transfer=new DataTransfer();transfer.items.add(file);
        form.elements.namedItem('cameraImages').files=transfer.files;
        await saveDiscussionImages(form);
      }
    } catch(err) {console.error('Captured photo save failed:',err);showToast(err.message||'Could not save captured photo.');}
    finally {hideAppLoading();if(continuous && overlay.isConnected){capture.disabled=false;status.textContent='Photo saved. Ready for another capture.';}}
  });
  await connect();
}
const appGalleryCache = { items:[], loadedSchool:'', selectedAlbum:'All', reportIds:new Set(), categories:[], huddleIds:new Set() };
async function loadAppGallery() {
  const school=activeSchoolContext();
  if(!school) {appGalleryCache.items=[];return;}
  const snap=await getDocs(collection(db,'appGalleryImages'));
  appGalleryCache.items=snap.docs.map(x=>({id:x.id,...x.data()})).filter(x=>x.schoolId===school).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  const cats=await getDocs(query(collection(db,'appGalleryCategories'),where('schoolId','==',school)));
  appGalleryCache.categories=cats.docs.map(d=>({id:d.id,...d.data()}));
  appGalleryCache.loadedSchool=school;
  appGalleryCache.huddleIds=new Set();
  if(state.session.accountType!=='family' && appGalleryCache.items.length){
    try {
      const hs=await getDocs(query(collection(db,'huddles'),where('members','array-contains',state.session.uid)));
      await Promise.allSettled(hs.docs.map(async h=>{
        const vs=await getDocs(collection(db,'huddles',h.id,'visuals'));
        for(const v of vs.docs){const data=v.data();for(const photo of appGalleryCache.items){if(data.sourceGalleryId===photo.id||v.id===photo.id||(data.dataUrl&&data.dataUrl===photo.dataUrl))appGalleryCache.huddleIds.add(photo.id);}}
      }));
    }catch(e){console.warn('Gallery Huddle indicators unavailable',e);}
  }
  appGalleryCache.reportIds=new Set([...appGalleryCache.reportIds].filter(id=>appGalleryCache.items.some(x=>x.id===id)));
}
function galleryAlbums(){return ['All',...new Set(['General',...appGalleryCache.categories.map(x=>x.name),...appGalleryCache.items.map(x=>x.album||'General')])].filter((x,i)=>i===0||x!=='All');}
function galleryOptions(all=false){return galleryAlbums().filter(x=>all||x!=='All').map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');}
function galleryActions(id='bulk'){return ['delete','download','move','pdf','huddle'].filter(k=>k!=='huddle'||canOpenTool(state.session,"huddle")).map(k=>`<button type="button" class="small ${k==='delete'?'danger':'secondary'}" data-gallery-action="${k}" data-photo="${escapeHtml(id)}">${({delete:'Delete',download:'Download',move:'Move',pdf:'Generate PDF',huddle:'Open a Huddle'})[k]}</button>`).join('');}
function galleryDialog(title,body,handler){const d=document.createElement('dialog');d.className='vv-camera-dialog';d.innerHTML=`<form><h3>${escapeHtml(title)}</h3>${body}<div class="actions"><button type="submit">Continue</button><button type="button" class="secondary" data-close>Cancel</button></div><p role="status"></p></form>`;document.body.append(d);d.addEventListener('close',()=>d.remove());d.querySelector('[data-close]').onclick=()=>d.close();d.querySelector('form').onsubmit=async ev=>{ev.preventDefault();ev.stopPropagation();const btn=d.querySelector('[type=submit]');btn.disabled=true;try{await handler(new FormData(ev.target));d.close();}catch(e){d.querySelector('[role=status]').textContent=e.message;btn.disabled=false;}};d.showModal();return d;}
async function galleryCategory(action){const old=appGalleryCache.selectedAlbum;const school=activeSchoolContext();if(action!=='add'&&['All','General'].includes(old))throw Error('Choose a custom category first.');galleryDialog(action==='add'?'Add category':action==='rename'?'Rename category':'Delete category',action==='remove'?'<p>Photos will move to General, not be deleted.</p>':`<label>Category name<input name="name" required maxlength="45" value="${action==='rename'?escapeHtml(old):''}"></label>`,async f=>{const name=action==='remove'?'General':String(f.get('name')).trim();if(!name||name==='All'||(action!=='remove'&&galleryAlbums().some(x=>x.toLowerCase()===name.toLowerCase())))throw Error('Choose a new category name.');if(action!=='remove')await setDoc(doc(collection(db,'appGalleryCategories')),{schoolId:school,name});if(action!=='add'){for(const x of appGalleryCache.items.filter(x=>x.album===old))await updateDoc(doc(db,'appGalleryImages',x.id),{album:name});for(const c of appGalleryCache.categories.filter(c=>c.name===old))await deleteDoc(doc(db,'appGalleryCategories',c.id));}appGalleryCache.selectedAlbum=name;await loadAppGallery();renderAppCamera();});}
async function galleryAction(action,key){if(action==="huddle"&&!canOpenTool(state.session,"huddle"))throw Error("The Huddle is not available for your role.");const photos=appGalleryCache.items.filter(x=>x.schoolId===activeSchoolContext()&&(key==='bulk'?appGalleryCache.reportIds.has(x.id):x.id===key));if(!photos.length)throw Error('Select photos first.');if(action==='download'){downloadSelectedGalleryPhotos(photos);return;}if(action==='move'){const source=activeSchoolContext();const schools=allowedSchoolIds();const d=galleryDialog('Move photos',`<p>${photos.length} selected · Existing Huddle attachments stay in place.</p><label>Destination location<select name="school">${schools.map(id=>`<option value="${escapeHtml(id)}" ${id===source?'selected':''}>${escapeHtml(getSchoolNameById(id))}</option>`).join('')}</select></label><label>Category<select name="album">${galleryOptions()}</select></label>`,async f=>{const dest=String(f.get('school'));const album=String(f.get('album')||'General');if(!allowedSchoolIds().includes(dest)||!allowedSchoolIds().includes(source))throw Error('Location access required.');const results=await Promise.allSettled(photos.map(x=>updateDoc(doc(db,'appGalleryImages',x.id),{schoolId:dest,album})));results.forEach((r,i)=>{if(r.status==='fulfilled')appGalleryCache.reportIds.delete(photos[i].id);});await loadAppGallery();renderAppCamera();const failed=results.filter(r=>r.status==='rejected').length;if(failed)throw Error(`${failed} photo(s) could not be moved. Close and select the remaining photos to retry.`);showToast(`${photos.length} photo(s) moved to ${getSchoolNameById(dest)}.`);});const school=d.querySelector('[name=school]'),album=d.querySelector('[name=album]'),submit=d.querySelector('[type=submit]');submit.textContent='Move photos';let seq=0;school.onchange=async()=>{const token=++seq;submit.disabled=true;album.disabled=true;try{const dest=school.value;const cats=dest===source?appGalleryCache.categories:(await getDocs(query(collection(db,'appGalleryCategories'),where('schoolId','==',dest)))).docs.map(x=>x.data());if(token!==seq)return;album.innerHTML=[...new Set(['General',...cats.map(x=>x.name),...(dest===source?galleryAlbums().filter(x=>x!=='All'):[])])].map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');d.querySelector('[role=status]').textContent='';}catch(e){if(token!==seq)return;album.innerHTML='<option>General</option>';d.querySelector('[role=status]').textContent='Could not load categories; General is available.';}finally{if(token===seq){submit.disabled=false;album.disabled=false;}}};return;}if(action==='pdf'){const d=galleryDialog('Generate photo PDF',`<label>Title<input name="title" value="Photo report"></label>${photos.map((x,i)=>`<div class="vv-camera-pdf-row"><img src="${escapeHtml(x.dataUrl)}" alt="Photo ${i+1}"><label>Notes<textarea name="note${i}" rows="3"></textarea></label></div>`).join('')}`,async f=>{const w=window.open('','_blank');if(!w)throw Error('Allow pop-ups to save the PDF.');w.document.write(`<!doctype html><html><head><title>OVA Photo Report</title><style>@page{margin:10mm}body{font:12px Arial;color:#24312f}header{background:#2f6f63;color:white;padding:10px;border-bottom:3px solid #e7b85f}h1{font-size:19px;margin:4px 0}article{display:flex;gap:12px;border-bottom:1px solid #ddd;padding:8px 0;break-inside:avoid}img{width:36%;max-height:220px;object-fit:contain;align-self:flex-start}p{white-space:pre-wrap;overflow-wrap:anywhere;flex:1}</style></head><body><header>OAK VILLAGE ACADEMY · VILLAGE VIBES<h1>${escapeHtml(f.get('title'))}</h1></header>${photos.map((x,i)=>`<article><img src="${escapeHtml(x.dataUrl)}"><p>${escapeHtml(f.get('note'+i)||'')}</p></article>`).join('')}</body></html>`);w.document.close();await Promise.all([...w.document.images].map(i=>i.decode().catch(()=>{})));w.focus();w.print();});d.querySelector('[type=submit]').textContent='Save PDF';return;}if(action==='huddle'){if(state.session.accountType==='family')throw Error('Huddle access required.');state.currentView='huddle';await huddle.open(photos);return;}if(action==='delete'){const used=new Set();let incomplete=false;try{const hs=await getDocs(query(collection(db,'huddles'),where('members','array-contains',state.session.uid)));for(const h of hs.docs){const v=await getDocs(collection(db,'huddles',h.id,'visuals'));if(v.docs.some(d=>photos.some(x=>d.id===x.id||d.data().sourceGalleryId===x.id||d.data().dataUrl===x.dataUrl)))used.add('Huddle: '+h.data().title);}const ds=await getDocs(query(collection(db,'campusDiscussionImages'),where('schoolId','==',activeSchoolContext())));if(ds.docs.some(d=>photos.some(x=>d.data().sourceGalleryId===x.id||d.data().dataUrl===x.dataUrl)))used.add('Campus Cares discussion');}catch(e){incomplete=true;}galleryDialog('Delete photos?',`<p>Delete ${photos.length} gallery photo(s) permanently?</p>${used.size?`<strong>Used in:</strong><p>${escapeHtml([...used].join(' · '))}</p>`:''}<p>Existing copied attachments will remain. Other private Huddles cannot be checked.${incomplete?' Some reference checks failed.':''}</p>`,async()=>{for(const x of photos){await deleteDoc(doc(db,'appGalleryImages',x.id));appGalleryCache.reportIds.delete(x.id);}await loadAppGallery();renderAppCamera();showToast('Gallery photos deleted.');});}}
function renderGalleryTiles(picker=false) {
  const items=appGalleryCache.items.filter(x=>appGalleryCache.selectedAlbum==='All'||(x.album||'General')===appGalleryCache.selectedAlbum);
  return items.map(x=>`<article class="vv-gallery-tile ${!picker&&appGalleryCache.reportIds.has(x.id)?'vv-photo-selected':''}"><div class="vv-photo-frame"><img src="${escapeHtml(x.dataUrl)}" alt="Gallery photo" loading="lazy">${!picker?`<label class="vv-photo-select" title="Select photo"><input aria-label="Select photo" type="checkbox" data-gallery-report-select="${escapeHtml(x.id)}" ${appGalleryCache.reportIds.has(x.id)?'checked':''}></label>${appGalleryCache.huddleIds.has(x.id)?'<span class="vv-photo-huddle" title="Attached to a Huddle you can access"><img src="tool-logos/huddle.png" alt="Attached to Huddle"></span>':''}`:''}</div><div class="vv-gallery-tile-footer"><span class="vv-photo-category">${escapeHtml(x.album||'General')}</span>${picker?`<button type="button" class="small" data-gallery-use="${escapeHtml(x.id)}">Use Photo</button>`:`<details class="vv-photo-menu"><summary aria-label="Photo actions" title="Photo actions">⋯</summary><div class="vv-photo-menu-panel">${galleryActions(x.id)}</div></details>`}</div></article>`).join('')||'<p class="helper">No photos in this album.</p>';
}
function renderDiscussionGalleryPicker(d){return `<div class="vv-gallery-picker"><div class="vv-gallery-picker-head"><strong>Choose from App Gallery</strong><button type="button" class="secondary small" data-gallery-picker-close>Close</button></div><p class="helper">Choose a saved photo to attach a separate copy. The gallery original stays available after completion.</p><div class="vv-gallery-grid">${renderGalleryTiles(true)}</div></div>`;}
function renderAppCamera(){
  state.currentView='appCamera';
  $app.innerHTML=pageShell(`<section class="card vv-gallery-page"><div class="tool-heading-row"><div><h2>App Camera</h2><p class="helper">Capture and organize photos for ${escapeHtml(getSchoolNameById(activeSchoolContext()))}. Images are compressed before saving.</p></div>${allowedSchoolIds().length>1?`<select data-gallery-school>${allowedSchoolIds().map(id=>`<option value="${escapeHtml(id)}" ${activeSchoolContext()===id?'selected':''}>${escapeHtml(getSchoolNameById(id))}</option>`).join('')}</select>`:''}</div><div class="vv-photo-actions"><button type="button" data-gallery-capture="camera">📷 Take Photo</button><button type="button" class="secondary" data-gallery-capture="files">＋ Add Photos</button><span class="helper">${appGalleryCache.items.length} saved photos</span><span class="helper" data-gallery-file-count></span></div><form id="appGalleryUploadForm" class="vv-gallery-upload"><input type="file" name="camera" accept="image/*" capture="environment"><input type="file" name="files" accept="image/*" multiple><label>Category <select name="album">${galleryOptions()}</select></label><button type="submit">Save Photos</button></form><div class="vv-gallery-filter"><label>Category <select data-gallery-filter>${galleryAlbums().map(a=>`<option ${appGalleryCache.selectedAlbum===a?'selected':''}>${escapeHtml(a)}</option>`).join('')}</select></label><button type="button" class="secondary small" data-gallery-category="add">＋ Category</button>${!["All","General"].includes(appGalleryCache.selectedAlbum)?`<button type="button" class="secondary small" data-gallery-category="rename">Rename</button><button type="button" class="danger small" data-gallery-category="remove">Delete category</button>`:""}</div><div class="vv-gallery-grid">${renderGalleryTiles()}</div>${appGalleryCache.reportIds.size?`<div class="vv-camera-floating"><strong>${appGalleryCache.reportIds.size} selected</strong>${galleryActions()}<button type="button" class="secondary small" data-gallery-clear>Clear</button></div>`:""}${state.galleryDeleteConfirm?`<div class="vv-gallery-delete-confirm" role="group"><strong>Delete this photo permanently?</strong><p>This removes it from the App Gallery. Existing discussion attachments are separate.</p><div class="actions"><button type="button" class="danger" data-gallery-delete-confirm="${state.galleryDeleteConfirm}">Delete Photo</button><button type="button" class="secondary" data-gallery-delete-cancel>Cancel</button></div></div>`:''}</section>${state.toast?`<div class="toast">${state.toast}</div>`:''}`);
}

// Download selected gallery images as a standards-compatible ZIP archive, with no external library.
function galleryZipCrc32(bytes) {
  let crc=0xffffffff;
  for (const b of bytes) {crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function galleryZipHeader(signature,length) {
  const bytes=new Uint8Array(length);const view=new DataView(bytes.buffer);view.setUint32(0,signature,true);return {bytes,view};
}
function downloadSelectedGalleryPhotos(photos) {
  const selected=photos||appGalleryCache.items.filter(x=>appGalleryCache.reportIds.has(x.id)&&x.schoolId===activeSchoolContext());
  if(!selected.length)throw Error('Select at least one photo to download.');
  const encoder=new TextEncoder(), parts=[], directory=[];
  let offset=0;
  selected.forEach((photo,index)=>{
    const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(photo.dataUrl||'');
    if(!match)throw Error(`Photo ${index+1} has an unsupported format.`);
    const binary=atob(match[2]),bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const ext=match[1]==='jpeg'?'jpg':match[1];
    const filename=encoder.encode(`VillageVibes-photo-${String(index+1).padStart(2,'0')}.${ext}`);
    const crc=galleryZipCrc32(bytes);
    const local=galleryZipHeader(0x04034b50,30);
    local.view.setUint16(4,20,true);local.view.setUint16(6,0x0800,true);
    local.view.setUint16(8,0,true);local.view.setUint32(14,crc,true);
    local.view.setUint32(18,bytes.length,true);local.view.setUint32(22,bytes.length,true);
    local.view.setUint16(26,filename.length,true);
    parts.push(local.bytes,filename,bytes);
    const central=galleryZipHeader(0x02014b50,46);
    central.view.setUint16(4,20,true);central.view.setUint16(6,20,true);
    central.view.setUint16(8,0x0800,true);central.view.setUint16(10,0,true);
    central.view.setUint32(16,crc,true);central.view.setUint32(20,bytes.length,true);
    central.view.setUint32(24,bytes.length,true);central.view.setUint16(28,filename.length,true);
    central.view.setUint32(42,offset,true);
    directory.push(central.bytes,filename);
    offset+=local.bytes.length+filename.length+bytes.length;
  });
  const directorySize=directory.reduce((n,x)=>n+x.length,0);
  const end=galleryZipHeader(0x06054b50,22);
  end.view.setUint16(8,selected.length,true);end.view.setUint16(10,selected.length,true);
  end.view.setUint32(12,directorySize,true);end.view.setUint32(16,offset,true);
  const blob=new Blob([...parts,...directory,end.bytes],{type:'application/zip'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`VillageVibes-Photos-${new Date().toISOString().slice(0,10)}.zip`;
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  showToast(`${selected.length} photo(s) downloaded as a ZIP folder.`);
}

async function saveAppGalleryPhotos(form){
 const schoolId=activeSchoolContext();if(!schoolId)throw Error('Choose a school first.');
 const files=[...Array.from(form.camera.files||[]),...Array.from(form.files.files||[])];if(!files.length)throw Error('Select or take a photo first.');
 if(files.length>12)throw Error('Upload up to 12 photos at once.');
 const album=String(form.album.value||'General').trim().slice(0,45)||'General';
 for(const file of files){const dataUrl=await compressDiscussionImage(file);await setDoc(doc(collection(db,'appGalleryImages')),{schoolId,album,dataUrl,createdByUid:state.session.uid,createdAt:serverTimestamp()});}
 await loadAppGallery();renderAppCamera();showToast(`${files.length} photo(s) saved to ${album}.`);
}
async function useGalleryPhoto(id){
 const d=state.campusCareDiscussions.find(x=>x.id===state.discussionGalleryPicker);requireRecordActiveSchool(d);
 const img=appGalleryCache.items.find(x=>x.id===id&&x.schoolId===recordSchoolIds(d)[0]);if(!img)throw Error('Photo is not available for this school.');
 if((d.imageIds||[]).length>=DISCUSSION_IMAGE_MAX_COUNT)throw Error('Discussion has reached the photo limit.');
 const ref=doc(collection(db,'campusDiscussionImages'));
 await setDoc(ref,{discussionId:d.id,schoolId:img.schoolId,sourceGalleryId:img.id,dataUrl:img.dataUrl,createdByUid:state.session.uid,createdAt:serverTimestamp()});
 try{await updateDoc(doc(db,'campusCareDiscussions',d.id),{imageIds:[...(d.imageIds||[]),ref.id],updatedAt:serverTimestamp()});}catch(e){await deleteDoc(ref);throw e;}
 discussionImageCache.set(ref.id,img.dataUrl);state.discussionGalleryPicker='';await loadCampusCareDiscussions();renderCampusCaresTool();showToast('Photo attached from gallery.');
}
async function saveDiscussionImages(form) {
  const d=state.campusCareDiscussions.find(x=>x.id===form.discussionId.value);
  requireRecordActiveSchool(d);
  if (d.completedAt) throw new Error('Completed discussions cannot accept new images.');
  const files=[...Array.from(form.images.files||[]),...Array.from(form.cameraImages?.files||[])];
  if(!files.length) throw new Error('Select one or more photos.');
  const oldIds=d.imageIds||[];
  if(oldIds.length+files.length>DISCUSSION_IMAGE_MAX_COUNT) throw new Error(`Up to ${DISCUSSION_IMAGE_MAX_COUNT} photos per discussion.`);
  const compressed=await Promise.all(files.map(compressDiscussionImage));
  const ids=[];
  try {
    for(const dataUrl of compressed) {
      const ref=doc(collection(db,'campusDiscussionImages'));
      await setDoc(ref,{ discussionId:d.id, schoolId:recordSchoolIds(d)[0], dataUrl, createdByUid:state.session.uid, createdAt:serverTimestamp() });
      ids.push(ref.id);discussionImageCache.set(ref.id,dataUrl);
    }
    await updateDoc(doc(db,'campusCareDiscussions',d.id),{imageIds:[...oldIds,...ids],updatedAt:serverTimestamp()});
  } catch(err) {
    await Promise.allSettled(ids.map(id=>deleteDoc(doc(db,'campusDiscussionImages',id))));
    throw err;
  }
  await loadCampusCareDiscussions();state.activeCampusDiscussionId=d.id;renderCampusCaresTool();showToast(`${ids.length} photo(s) added.`);
}
async function completeCampusDiscussion(id) {
  const d=state.campusCareDiscussions.find(x=>x.id===id);
  requireRecordActiveSchool(d);
  if(d.completedAt) return;

  // First mark completed. Keep image IDs until every delete succeeds, so cleanup can be retried.
  await updateDoc(doc(db,'campusCareDiscussions',id),{completedAt:new Date().toISOString(),completedByUid:state.session.uid,updatedAt:serverTimestamp()});
  const ids=d.imageIds||[];
  const results=await Promise.allSettled(ids.map(x=>deleteDoc(doc(db,'campusDiscussionImages',x))));
  const failed=ids.filter((_,i)=>results[i].status==='rejected');
  await updateDoc(doc(db,'campusCareDiscussions',id),{imageIds:failed,imagesCleanupPending:failed.length>0,updatedAt:serverTimestamp()});
  ids.filter(id=>!failed.includes(id)).forEach(id=>discussionImageCache.delete(id));
  await loadCampusCareDiscussions();state.activeCampusDiscussionId='';renderCampusCaresTool();
  showToast(failed.length?'Discussion completed, but some photos could not be deleted. Contact an administrator.':'Discussion completed and photos deleted.');
}

async function saveCampusDiscussion(form) {
  const schoolId = requiredSchoolFromForm(form);
  const schoolIds = [schoolId];
  const discussionRef = doc(collection(db,"campusCareDiscussions"));
  await setDoc(discussionRef, {
    title: form.title.value.trim(),
    description: form.description.value.trim(),
    schoolId, schoolIds,
    createdByUid: state.session.uid,
    createdByName: getUserUsedName(state.session),
    notes: [], imageIds:[], completedAt:"", proposedSolution: "", approved:false, approvedByUid:"", approvedByName:"", approvedAt:"",
    active:true, createdAt:serverTimestamp(), updatedAt:serverTimestamp()
  });
  await loadCampusCareDiscussions();
  state.activeCampusDiscussionId = discussionRef.id;
  state.modal = null;
  state.campusCaresTab = "discussions";
  renderCampusCaresTool();
  createNotificationsForUsers(usersAllowedForNotification("campusNotes",schoolIds).filter(u=>u.uid!==state.session.uid),{title:"New campus discussion",body:"A new discussion was opened for your campus.",tool:"campusCares",targetTab:"discussions",schoolIds}).catch(console.warn);
  showToast("Discussion added.");
}

async function editCampusDiscussion(form) {
  const d=state.campusCareDiscussions.find(x=>x.id===form.discussionId.value);
  requireRecordActiveSchool(d);
  if(d.completedAt) throw Error('Completed discussions cannot be edited.');
  const title=form.title.value.trim(), description=form.description.value.trim();
  if(!title||!description) throw Error('Enter a title and details.');
  await updateDoc(doc(db,'campusCareDiscussions',d.id),{title,description,updatedAt:serverTimestamp()});
  state.modal=null;
  await loadCampusCareDiscussions();renderCampusCaresTool();showToast('Discussion updated.');
}
async function deleteDiscussionImage(id) {
  const d=state.campusCareDiscussions.find(x=>(x.imageIds||[]).includes(id));
  requireRecordActiveSchool(d);
  if(d.completedAt) throw Error('Completed discussions cannot be edited.');
  // Remove the reference first so the attachment is no longer visible, then delete its data.
  await updateDoc(doc(db,'campusCareDiscussions',d.id),{imageIds:(d.imageIds||[]).filter(x=>x!==id),updatedAt:serverTimestamp()});
  try {await deleteDoc(doc(db,'campusDiscussionImages',id));discussionImageCache.delete(id);}
  catch(err) {console.error('Orphaned image needs cleanup',id,err);showToast('Photo detached, but storage cleanup failed.');}
  state.discussionImageRemoveConfirm='';await loadCampusCareDiscussions();renderCampusCaresTool();
}
async function saveCampusDiscussionNote(form) {
  const discussion = state.campusCareDiscussions.find(d=>d.id===form.discussionId.value); if(!discussion) return;
  requireRecordActiveSchool(discussion);
  const text = form.note.value.trim(); if(!text) return;
  const notes = [...(discussion.notes||[]), { text, byUid:state.session.uid, byName:getUserUsedName(state.session), at:new Date().toISOString() }];
  await updateDoc(doc(db,"campusCareDiscussions",discussion.id), { notes, updatedAt:serverTimestamp() });
  await loadCampusCareDiscussions();
  state.activeCampusDiscussionId = discussion.id;
  createNotificationsForUsers(usersAllowedForNotification("campusNotes",recordSchoolIds(discussion)).filter(u=>u.uid!==state.session.uid),{title:"Campus discussion updated",body:"A new note was added to a campus discussion.",tool:"campusCares",targetTab:"discussions",schoolIds:recordSchoolIds(discussion)}).catch(console.warn);
  renderCampusCaresTool();
}

async function saveCampusDiscussionSolution(form) {
  const discussion = state.campusCareDiscussions.find(d=>d.id===form.discussionId.value); if(!discussion) return;
  requireRecordActiveSchool(discussion);
  await updateDoc(doc(db,"campusCareDiscussions",discussion.id), { proposedSolution: form.proposedSolution.value.trim(), updatedAt:serverTimestamp() });
  await loadCampusCareDiscussions();
  state.activeCampusDiscussionId = discussion.id;
  renderCampusCaresTool();
  showToast("Proposed solution saved.");
}

async function approveCampusDiscussion(id) {
  requireRecordActiveSchool(state.campusCareDiscussions.find(d=>d.id===id));
  await updateDoc(doc(db,"campusCareDiscussions",id), { approved:true, approvedByUid:state.session.uid, approvedByName:getUserUsedName(state.session), approvedAt:new Date().toISOString(), updatedAt:serverTimestamp() });
  await loadCampusCareDiscussions(); state.activeCampusDiscussionId=id; renderCampusCaresTool(); showToast("Solution approved.");
}

async function removeCampusDiscussion(form) {
  const id = form.discussionId.value;
  requireRecordActiveSchool(state.campusCareDiscussions.find(d=>d.id===id));
  await updateDoc(doc(db,"campusCareDiscussions",id), { active:false, removedAt:new Date().toISOString(), removedByUid:state.session.uid, removedByName:getUserUsedName(state.session), removalReason:form.reason.value.trim(), updatedAt:serverTimestamp() });
  state.modal=null; state.activeCampusDiscussionId=""; await loadCampusCareDiscussions(); renderCampusCaresTool(); showToast("Discussion removed.");
}

async function createCampusTaskFromDiscussion(form) {
  const discussion = state.campusCareDiscussions.find(d=>d.id===form.discussionId.value); if(!discussion) return;
  requireRecordActiveSchool(discussion);
  const loc = state.campusCareLocations.find(l=>l.id===(form.buildingId?.value||""));
  const taskRef = doc(collection(db,"campusCareTasks"));
  const leaderNotes = (discussion.notes||[]).map(n=>({ ...n, text:`Discussion note: ${n.text||""}` }));
  if (discussion.proposedSolution) leaderNotes.push({ text:`Proposed solution: ${discussion.proposedSolution}`, byUid:discussion.approvedByUid||state.session.uid, byName:discussion.approvedByName||getUserUsedName(state.session), at:new Date().toISOString() });
  await setDoc(taskRef, {
    usedName: discussion.createdByName || getUserUsedName(state.session), submittedByUid: discussion.createdByUid || state.session.uid, submittedByName: discussion.createdByName || getUserUsedName(state.session),
    schoolId: recordSchoolIds(discussion)[0], schoolIds: [recordSchoolIds(discussion)[0]], buildingId: form.buildingId?.value||"", buildingName: loc?.building || "", sublocation: form.sublocation?.value||"", ...sharedCampusPayload(form,recordSchoolIds(discussion)[0]),
    taskNeeded: form.taskNeeded.value.trim(), additionalInfo: form.additionalInfo.value.trim(), statusId:"", statusName:"", statusColor:"",
    assignedToUids: [], assignedToNames: [], leaderNotes, statusUpdates: [], sourceDiscussionId: discussion.id, active:true, createdAt:serverTimestamp(), updatedAt:serverTimestamp()
  });
  await updateDoc(doc(db,"campusCareDiscussions",discussion.id), { convertedToTaskId:taskRef.id, convertedAt:new Date().toISOString(), updatedAt:serverTimestamp() });
  state.modal=null; state.campusCaresTab="all"; await Promise.all([loadCampusCareTasks(), loadCampusCareDiscussions()]); renderCampusCaresTool(); showToast("Discussion converted to a Campus Cares task.");
}
function renderCampusCaresAdminTab(){
  return `<div class="grid two"><div class="card subtle-card"><h3>Legacy locations</h3><p class="helper">New spaces are managed centrally in Locations & Spaces. Existing records are preserved.</p><button type="button" data-tool="spaces">Open Locations & Spaces</button><div class="admin-list">${state.campusCareLocations.map(l=>`<div class="admin-list-row"><span><strong>${escapeHtml(l.building)}</strong><small>${escapeHtml((l.sublocations||[]).join(", "))}</small></span><span><button type="button" class="small secondary" data-edit-campus-location="${l.id}">Edit</button><button type="button" class="small danger" data-delete-campus-location="${l.id}">Hide</button></span></div>`).join("") || `<div class="empty">No locations yet.</div>`}</div></div><div class="card subtle-card"><h3>Status List</h3><button type="button" data-modal="addCampusCareStatus">Add Status</button><div class="admin-list">${state.campusCareStatuses.map(st=>`<div class="admin-list-row" style="border-left:8px solid ${st.color||'#fff7cc'}"><span><strong>${escapeHtml(st.name)}</strong><small>${escapeHtml(st.color||"")}</small></span><span><button type="button" class="small secondary" data-edit-campus-status="${st.id}">Edit</button><button type="button" class="small danger" data-delete-campus-status="${st.id}">Hide</button></span></div>`).join("") || `<div class="empty">No statuses yet.</div>`}</div></div></div>`;
}
function renderCampusCaresTool(){
  state.currentView="campusCares";
  const canSubmit = hasToolPermission(state.session,"campusCares","submit") || hasFullDevAccess(state.session);
  const canAssigned = hasToolPermission(state.session,"campusCares","assigned") || hasToolPermission(state.session,"campusCares","manage") || hasFullDevAccess(state.session);
  const canViewAll = hasToolPermission(state.session,"campusCares","viewAll") || hasToolPermission(state.session,"campusCares","manage") || hasFullDevAccess(state.session);
  const canManage = hasToolPermission(state.session,"campusCares","manage") || hasFullDevAccess(state.session);
  const tabs=[];
  if(canSubmit) tabs.push(['submitted','Tasks I Have Submitted']);
  if(canAssigned) tabs.push(['assigned','Tasks Assigned To Me']);
  if(canViewAll) tabs.push(['all','All Tasks']);

  if(canManage) tabs.push(['completed','Completed Tasks']);
  if(!tabs.length) tabs.push(['submitted','Tasks I Have Submitted']);
  if(!tabs.some(t=>t[0]===state.campusCaresTab)) state.campusCaresTab=tabs[0][0];
  const submitButton = canSubmit ? `<button type="button" data-open-campus-submit>Submit a Request</button>` : "";
  $app.innerHTML=pageShell(`<section class="card"><div class="tool-heading-row"><h2>Campus Cares</h2>${allowedSchoolIds().length>1?`<label class="campus-school-picker">School <select data-campus-school-switch>${allowedSchoolIds().map(id=>`<option value="${escapeHtml(id)}" ${id===activeSchoolContext()?'selected':''}>${escapeHtml(getSchoolNameById(id))}</option>`).join('')}</select></label>`:`<span class="helper">${escapeHtml(getSchoolNameById(activeSchoolContext()))}</span>`}${submitButton}</div><div class="nav-tabs">${tabs.map(([k,l])=>`<span class="${state.campusCaresTab===k?'active':''}">${shortcutTabMarkup("campusCares",k,l)}</span>`).join('')}</div>${state.campusCaresTab==='discussions'?renderCampusDiscussionsTab(canManage):renderCampusCareTable(state.campusCaresTab,canManage)}</section>${state.modal?renderModal():""}${state.toast?`<div class="toast">${state.toast}</div>`:""}`);
}
function renderCampusCareSubmitForm(){
  const u=state.session||{}; const defaultBuilding=u.defaultCampusCareBuildingId||""; const loc=state.campusCareLocations.find(l=>l.id===defaultBuilding)||state.campusCareLocations[0]; const defaultSub=u.defaultCampusCareSublocation||"";
  return `<form id="campusCareRequestForm" class="stack">${schoolContextField()}<label>Used Name<input name="usedName" required value="${escapeHtml(getUserUsedName(u))}"></label>${sharedSpaceRows.some(x=>x.available&&allowedSchoolIds().includes(x.schoolId))?sharedCampusFields(activeSchoolContext()):`<div class="grid two legacy-space"><label>Building<select name="buildingId" data-campus-building required>${state.campusCareLocations.map(l=>`<option value="${l.id}" ${loc?.id===l.id?'selected':''}>${escapeHtml(l.building)}</option>`).join('')}</select></label><label>Sublocation<select name="sublocation" data-campus-sublocation required>${(loc?.sublocations||[]).map(sl=>`<option ${defaultSub===sl?'selected':''}>${escapeHtml(sl)}</option>`).join('')}</select></label></div>`}<label>Task Needed<input name="taskNeeded" required maxlength="160" placeholder="What needs to be done?"></label><label>Additional Information <input name="additionalInfo" maxlength="240" placeholder="Optional details"></label><button>Submit Request</button></form>`;
}
function campusTasksForTab(tab){ let tasks=state.campusCareTasks.filter(t=>t.active!==false).filter(t=>campusTaskInUserScope(t)); if(tab==='submitted') tasks=tasks.filter(t=>t.submittedByUid===state.session.uid&&!isCampusCompleted(t)); if(tab==='assigned') tasks=tasks.filter(t=>(t.assignedToUids||[]).includes(state.session.uid)&&!isCampusCompleted(t)); if(tab==='all') tasks=tasks.filter(t=>!isCampusCompleted(t)); if(tab==='completed') tasks=tasks.filter(isCampusCompleted); return tasks; }
function campusStatusDisplay(t) { const updates = campusNoteList(t.statusUpdates||[]); if (!updates.length) return `<span class="muted">No status update yet.</span>`; const latest=updates[updates.length-1]; return `<div class="inline-status-update"><strong>${escapeHtml(latest.byName||'Status')}</strong> <small>${campusShortStamp(latest.at)}</small><p>${escapeHtml(latest.text||'')}</p></div>`; }
function renderCampusCareTable(tab,canManage){ const tasks=campusTasksForTab(tab); return `<div class="sheet-scroll"><table class="campus-sheet"><thead><tr><th>Status</th><th>Submitted</th><th>Submitted By</th><th>Location</th><th>Task Needed</th><th>Additional Info</th><th>Status Update</th><th>Assign Task</th></tr></thead><tbody>${tasks.map(t=>renderCampusCareRow(t,canManage)).join('') || `<tr><td colspan="8" class="empty">No tasks here yet.</td></tr>`}</tbody></table></div>`; }
function renderCampusCareRow(t,canManage){ const st=getCampusStatus(t.statusId); const statusCell = canManage ? `<select data-campus-status-change="${t.id}"><option value="" ${!t.statusId?'selected':''}>No status</option>${state.campusCareStatuses.map(s=>`<option value="${s.id}" ${s.id===t.statusId?'selected':''}>${escapeHtml(s.name)}</option>`).join('')}</select>` : escapeHtml(st.name || ""); const assignCell = canManage ? `<button type="button" class="small secondary" data-campus-assign="${t.id}">Assign (${(t.assignedToNames||[]).length})</button>` : escapeHtml((t.assignedToNames||[]).join(', ')); return `<tr style="background:${st.color||t.statusColor||''}"><td>${statusCell}</td><td>${campusDate(t.createdAt)}<br><small>${campusTime(t.createdAt)}</small></td><td>${escapeHtml(t.usedName||t.submittedByName||'')}</td><td>${escapeHtml(t.spacePath||[t.buildingName,t.sublocation].filter(Boolean).join(", "))}</td><td>${escapeHtml(t.taskNeeded||'')}</td><td>${escapeHtml(t.additionalInfo||'')}</td><td>${campusStatusDisplay(t)}${canManage?`<button type="button" class="small secondary" data-campus-notes="${t.id}">Notes / Status</button>`:''}</td><td>${assignCell}</td></tr>`; }

function renderCampusDiscussionsTab(canManage) {
  const discussions=activeCampusDiscussions();
  const active=discussions.find(d=>d.id===state.activeCampusDiscussionId)||discussions[0];
  const list=discussions.map(d=>`<button type="button" class="vv-discussion-item ${active?.id===d.id?'selected':''}" data-open-campus-discussion="${d.id}"><span class="vv-discussion-item-title">${escapeHtml(d.title||'Discussion')}</span><span class="vv-discussion-item-meta">${escapeHtml(getSchoolNameById(d.schoolId||(d.schoolIds||[])[0]))}${(d.imageIds||[]).length?' · 📷 '+d.imageIds.length:''}</span><span class="vv-discussion-item-desc">${escapeHtml(d.description||'')}</span></button>`).join('')||'<div class="empty">No open discussions at this school.</div>';
  return `<div class="vv-discussion-layout"><aside class="vv-discussion-sidebar"><div class="vv-discussion-sidebar-head"><h3>Ongoing Discussions</h3><button type="button" class="small" data-modal="addCampusDiscussion">+ Add</button></div><div class="vv-discussion-items">${list}</div></aside><main class="vv-discussion-main">${active?renderCampusDiscussionDetail(active,canManage):'<div class="vv-discussion-empty">Select a discussion or add a new one to get started.</div>'}</main></div>`;
}
function renderCampusDiscussionDetail(d,canManage) {
  const notes=campusNoteList(d.notes||[]);
  const bubble=n=>`<div class="chat-note ${n.byUid===state.session.uid?'mine':'theirs'}"><div class="chat-note-line"><strong>${escapeHtml(n.byName||'')}</strong><small>${campusShortStamp(n.at)}</small><span>${escapeHtml(n.text||'')}</span></div></div>`;
  const images=(d.imageIds||[]).map(id=>discussionImageCache.get(id)?`<div class="vv-discussion-photo-tile"><button type="button" class="vv-discussion-photo-open" data-discussion-image-view="${id}" aria-label="View photo"><img loading="lazy" src="${discussionImageCache.get(id)}" alt="Discussion attachment"></button><button type="button" class="vv-discussion-photo-remove" data-discussion-image-remove="${id}" aria-label="Remove photo" title="Remove photo">×</button>${state.discussionImageRemoveConfirm===id?`<div class="vv-discussion-photo-confirm"><strong>Remove photo?</strong><div><button type="button" class="danger small" data-discussion-image-delete="${id}">Remove</button><button type="button" class="secondary small" data-discussion-image-cancel>Cancel</button></div></div>`:''}</div>`:'<span class="helper">Photo loading…</span>').join('');
  const confirmBox=state.confirmCompleteDiscussionId===d.id?`<div class="vv-discussion-confirm" role="group" aria-label="Confirm completion"><strong>Complete this discussion?</strong><span>Attached discussion photos will be permanently deleted. Gallery originals are kept.</span><div class="actions"><button type="button" class="danger small" data-confirm-discussion-complete="${d.id}">Yes, complete & delete attachments</button><button type="button" class="secondary small" data-cancel-discussion-complete>Cancel</button></div></div>`:'';
  return `<div class="vv-discussion-detail"><div class="vv-discussion-titlebar"><div><span class="vv-discussion-school">${escapeHtml(getSchoolNameById(recordSchoolIds(d)[0]))}</span><h3>${escapeHtml(d.title||'Discussion')}</h3><p>${escapeHtml(d.description||'')}</p></div>${canManage?`<div class="vv-discussion-heading-actions"><button type="button" class="secondary small" data-discussion-edit="${d.id}">✎ Edit</button><button type="button" class="vv-discussion-complete" data-complete-campus-discussion="${d.id}">✓ Mark Completed</button></div>`:''}</div>
    ${confirmBox}
    ${d.approved?`<p class="pill good">Approved by ${escapeHtml(d.approvedByName||'leader')}</p>`:''}
    <section class="vv-discussion-section"><h4>Photos <small>${(d.imageIds||[]).length}/${DISCUSSION_IMAGE_MAX_COUNT}</small></h4>${images?`<div class="vv-discussion-photos">${images}</div>`:'<p class="helper">No photos attached yet.</p>'}<div class="vv-photo-actions"><button type="button" class="secondary small" data-discussion-photo-source="camera">📷 Camera</button><button type="button" class="secondary small" data-discussion-photo-source="files">＋ Upload</button><button type="button" class="secondary small" data-discussion-photo-source="gallery">▦ App Gallery</button></div><form id="campusDiscussionImagesForm" class="vv-discussion-upload vv-hidden-upload"><input type="hidden" name="discussionId" value="${d.id}"><input type="file" name="images" accept="image/*" multiple><input type="file" name="cameraImages" accept="image/*" capture="environment"><button type="submit" class="secondary small">Add Photos</button></form>${state.discussionGalleryPicker===d.id?renderDiscussionGalleryPicker(d):''}</section>
    <section class="vv-discussion-section"><h4>Discussion Notes</h4><div class="chat-thread discussion-chat">${notes.map(bubble).join('')||'<p class="helper">No notes yet.</p>'}</div><form id="campusDiscussionNoteForm" class="chat-input-row"><input type="hidden" name="discussionId" value="${d.id}"><input name="note" placeholder="Add a note…" autocomplete="off" required><button>Add</button></form></section>
    <section class="vv-discussion-section"><h4>Proposed Solution</h4><form id="campusDiscussionSolutionForm" class="stack"><input type="hidden" name="discussionId" value="${d.id}"><textarea name="proposedSolution" rows="3" placeholder="What would help resolve this?">${escapeHtml(d.proposedSolution||'')}</textarea><div class="actions"><button type="submit">Save Solution</button>${canManage?`<button type="button" class="secondary" data-approve-campus-discussion="${d.id}">Approve</button><button type="button" class="secondary" data-convert-campus-discussion="${d.id}">Make Campus Cares Task</button><button type="button" class="danger" data-remove-campus-discussion="${d.id}">Remove</button>`:''}</div></form></section></div>`;
}

function renderSystemAdmin() {
  configureMonitor(()=>state.currentView,()=>isSystemAdmin(state.session));
  state.currentView = "systemAdmin";
  if (!canUseSystemAdmin(state.session)) {
    renderHome();
    return;
  }

  $app.innerHTML = pageShell(`
    <section class="card">
      <h2>System Admin Panel</h2>
      <p class="helper">Configure the app foundation that leaders use.</p>
      <div class="nav-tabs">
        <button class="${state.adminTab === "schools" ? "active" : ""}" data-tab="schools">Schools</button>
        <button class="${state.adminTab === "positions" ? "active" : ""}" data-tab="positions">Positions</button>
        <button class="${state.adminTab === "roles" ? "active" : ""}" data-tab="roles">Roles</button>
        <button class="${state.adminTab === "tools" ? "active" : ""}" data-tab="tools">Permissions</button>
        <button class="${state.adminTab === "moneyRequests" ? "active" : ""}" data-tab="moneyRequests">Money Requests</button>
        <button class="${state.adminTab === "campusCares" ? "active" : ""}" data-tab="campusCares">Campus Cares</button>
        <button class="${state.adminTab === "notifications" ? "active" : ""}" data-tab="notifications">Notifications</button>
        ${isSystemAdmin(state.session)?`<button data-tab="firebaseMonitor" class="${state.adminTab === "firebaseMonitor" ? "active" : ""}">Firebase Monitor</button>`:""}
        <button class="${state.adminTab === "branding" ? "active" : ""}" data-tab="branding">Branding</button>
        ${hasFullDevAccess(state.session)?`<button class="${state.adminTab==="leaderPilot"?"active":""}" data-tab="leaderPilot">Leader Pilot</button>`:""}
      </div>

      ${state.adminTab==="leaderPilot"&&hasFullDevAccess(state.session)?renderLeaderPilotAdmin():""}
      ${state.adminTab === "firebaseMonitor" && isSystemAdmin(state.session) ? monitorHTML() : ""}
      ${state.adminTab === "schools" ? `
        <div class="actions" style="justify-content:flex-start;">
          <button data-modal="addSchool">Add New School</button><button data-tool="spaces">Locations & Spaces</button>
        </div>
        <div class="name-grid admin-name-grid">
          ${state.schools.length ? state.schools.map(s => `
            <button class="name-button" data-edit-school="${s.id}" type="button">
              ${s.name}
              <span>${s.code || ""}</span>
            </button>
          `).join("") : `<div class="empty grid-empty">No schools yet.</div>`}
        </div>
      ` : ""}

      ${state.adminTab === "positions" ? `
        <div class="actions" style="justify-content:flex-start;">
          <button data-modal="addPosition">Add New Position</button>
        </div>
        <div class="name-grid admin-name-grid">
          ${state.positions.length ? state.positions.map(p => `
            <button class="name-button" data-edit-position="${p.id}" type="button">
              ${p.name}
              <span>${p.classNumber ? `Class ${p.classNumber}` : "No class number"}</span>
            </button>
          `).join("") : `<div class="empty grid-empty">No positions yet.</div>`}
        </div>
      ` : ""}

      ${state.adminTab === "roles" ? `
        <div class="actions" style="justify-content:flex-start;">
          <button data-modal="addRole">Add New Role</button>
        </div>
        <div class="name-grid admin-name-grid">
          ${state.roles.length ? state.roles.map(r => `
            <button class="name-button" data-edit-role="${r.id}" type="button">
              ${r.name}
              <span>${r.key || ""}</span>
            </button>
          `).join("") : `<div class="empty grid-empty">No roles yet.</div>`}
        </div>
      ` : ""}

      ${state.adminTab === "tools" ? renderToolsTab() : ""}

      ${state.adminTab === "branding" ? renderBrandingSettingsTab() : ""}

      ${state.adminTab === "campusCares" ? `${isSystemAdmin(state.session) ? `<div class="card subtle-card danger-zone"><h3>Dev Testing Cleanup</h3><p class="helper">Deletes every Campus Cares request in Firestore. Use only for testing cleanup.</p><button class="danger" type="button" data-nuke-campus-care-requests>Nuke All Campus Cares Requests</button></div>` : ""}${renderCampusCaresAdminTab()}` : ""}

      ${state.adminTab === "moneyRequests" ? `
        ${isSystemAdmin(state.session)&&!leaderPilotEnabled ? `<div class="card subtle-card danger-zone"><h3>Dev Testing Cleanup</h3><p class="helper">Deletes every money request in Firestore. Use only for testing cleanup.</p><button class="danger" type="button" data-nuke-money-requests>Nuke All Money Requests</button></div>` : ""}
        <div class="actions" style="justify-content:flex-start;">
          <button data-modal="addMoneyRequestType">Add Request Type</button>
        </div>

        <div class="name-grid admin-name-grid">
          ${state.moneyRequestTypes.length ? state.moneyRequestTypes.map(t => `
            <button class="name-button" data-edit-request-type="${t.id}" type="button">
              ${t.name}
              <span>${(t.fields || []).length} fields</span>
            </button>
          `).join("") : `<div class="empty grid-empty">No request types yet.</div>`}
        </div>
      ` : ""}


    </section>
    ${state.modal ? renderModal() : ""}
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}

function renderAdmin() {
  renderSystemAdmin();
}

function renderLeaderPilotAdmin(){
  return `<section class="card subtle-card stack"><h3>Leader pilot · Money Requests</h3><p class="helper">Prepare your administrator account, test the candidate Firebase rules, then create a temporary sign-in code for each leader. Other tools remain administrator-only during this pilot.</p><label>Administrator Firebase UID<input readonly value="${escapeHtml(state.session?.uid||"")}"></label>
  ${!state.session?.pilotEnabled?`<form class="stack" id="pilotSetupForm"><p>Confirm your existing personal password to prepare your employee-ID sign-in. Do not publish the candidate rules before this step is complete.</p>${passwordFieldHtml("password","Current administrator password",{autocomplete:"current-password"})}<button>Prepare administrator sign-in</button></form>`:`<div class="actions"><button data-modal="pilotInvite">+ Invite leader</button><button type="button" class="secondary" data-publish-pilot-budgets>Refresh pilot budget permissions</button></div><p class="helper">Prepared · in-app setup does not publish Firebase rules. Do not distribute invitations until the rule tests and deployment checks in README are complete.</p><div class="admin-list">${state.users.filter(u=>u.pilotEnabled&&u.uid!==state.session.uid).map(u=>`<div class="admin-list-row"><span><strong>${escapeHtml(u.usedName||u.displayName||"Leader")}</strong><small>${escapeHtml(u.teamPosition||"")} · ${escapeHtml(u.employeeId||"")} · ${u.passwordSet?"Activated":"Awaiting setup"}</small></span><button type="button" class="secondary small" data-edit-user="${escapeHtml(u.uid)}">Manage</button></div>`).join("")||'<p class="empty">No invited leaders yet.</p>'}</div>`}
  </section>`;
}
function renderModal() {
  if(state.modal.type==="pilotDeactivate"){
    return `<div class="modal-backdrop"><form class="modal card stack" id="pilotDeactivateForm"><h2>Deactivate ${escapeHtml(getUserUsedName(state.modal.user))}?</h2><p>They will lose pilot access. Existing requests and approval history will remain intact.</p><div class="actions"><button class="danger">Deactivate account</button><button class="secondary" type="button" data-close-modal>Cancel</button></div></form></div>`;
  }
  if(state.modal.type==="pilotInvite"){
    if(!hasFullDevAccess(state.session))return "";
    const roles=state.roles.filter(r=>!isSystemAdmin({role:r.key,roles:[r.key,r.name]}));
    return `<div class="modal-backdrop"><form class="modal card stack" id="pilotInviteForm" autocomplete="off"><h2>Invite a leader</h2><div class="grid two"><label>First name<input name="firstName" required></label><label>Last name<input name="lastName" required></label></div><label>Employee ID<input name="employeeId" inputmode="numeric" pattern="[0-9]+" maxlength="24" required></label><label>Role<select name="roleId" required><option value="">Choose role</option>${roles.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join("")}</select></label><label>Position<select name="teamPosition" required><option value="">Choose position</option>${state.positions.map(p=>`<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}</option>`).join("")}</select></label><strong>Locations</strong><div class="grid two">${state.schools.filter(x=>x.active!==false).map(x=>`<label class="check-row"><input style="width:auto" type="checkbox" name="schoolIds" value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</label>`).join("")}</div><div class="actions"><button>Create invitation</button><button class="secondary" type="button" data-close-modal>Cancel</button></div></form></div>`;
  }
  if(state.modal.type==="pilotInviteResult"){
    const m=state.modal;return `<div class="modal-backdrop"><div class="modal card stack"><h2>Invitation for ${escapeHtml(m.name)}</h2><p class="helper">Copy these now. The temporary code is not saved in Firestore. Send the code to the leader privately. For better security, share the link and code separately. Do not distribute until pilot deployment checks pass.</p><label>Sign-in link<input readonly value="${escapeHtml(m.link)}"></label><label>Employee ID<input readonly value="${escapeHtml(m.employeeId)}"></label><label>Temporary sign-in code<input readonly value="${escapeHtml(m.code)}"></label><div class="actions"><button type="button" data-copy-pilot-invite>Copy link and code</button><button type="button" class="secondary" data-close-modal>Done</button></div></div></div>`;
  }
  if (state.modal.type === "login") {
    const u = state.modal.user;
    return `
      <div class="modal-backdrop"><form class="modal card" id="loginForm" autocomplete="off">
        <h2>${u.firstName} ${u.lastName}</h2>
        <p class="helper">${u.passwordSet ? "Enter your password." : "Enter your 4-digit PIN."}</p>
        ${passwordFieldHtml("credential", u.passwordSet ? "Password" : "PIN", { autocomplete: u.passwordSet ? "new-password" : "one-time-code", inputmode: u.passwordSet ? "text" : "numeric", maxlength: u.passwordSet ? "99" : "4" })}
        <label class="stay-login-toggle">
          <input type="checkbox" name="stayLoggedIn" ${getStayLoggedInPreference() ? "checked" : ""} />
          <span class="stay-switch" aria-hidden="true"></span>
          <span class="stay-text">Stay logged in on this device</span>
        </label>
        ${modalErrorHtml()}
        <div class="actions"><button>Login</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "adminPasswordLogin") {
    const u = state.modal.user;
    return `
      <div class="modal-backdrop"><form class="modal card" id="adminPasswordLoginForm" autocomplete="off">
        <h2>Admin / Leader Login</h2>
        <p class="helper">Logging in as <strong>${u.firstName} ${u.lastName}</strong>.</p>
        ${passwordFieldHtml("password", "Password", { autocomplete: "new-password" })}
        <label class="stay-login-toggle">
          <input type="checkbox" name="stayLoggedIn" ${getStayLoggedInPreference() ? "checked" : ""} />
          <span class="stay-switch" aria-hidden="true"></span>
          <span class="stay-text">Stay logged in on this device</span>
        </label>
        ${modalErrorHtml()}
        <div class="actions"><button>Log In</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "approvalPassword") {
    const count = state.modal.ids?.length || 0;
    const label = state.modal.stage === "pendingDoso" ? "DOSO approval" : "Owner approval";
    return `
      <div class="modal-backdrop"><form class="modal card" id="approvalPasswordForm" autocomplete="off">
        <h2>Confirm ${label}</h2>
        <p class="helper">Enter your password once to approve ${count} request${count === 1 ? "" : "s"}.</p>
        ${passwordFieldHtml("password", "Password")}
        ${modalErrorHtml()}
        <div class="actions"><button>Approve ${count}</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "selfDosoApproval") {
    const count = state.modal.ids?.length || 1;
    return `
      <div class="modal-backdrop"><form class="modal card" id="selfDosoApprovalForm" autocomplete="off">
        <h2>Approve your request?</h2>
        <p class="helper">As the DOSO of this school, you can automatically approve your own request. Please type in your password to approve this request.</p>
        ${passwordFieldHtml("password", "Password", { autocomplete: "new-password" })}
        ${modalErrorHtml()}
        <div class="actions"><button>Approve ${count}</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "editDeniedMoneyRequest") {
    return renderEditDeniedMoneyRequestModal(state.modal.request);
  }

  if (state.modal.type === "denyMoneyRequest") {
    return `
      <div class="modal-backdrop"><form class="modal card" id="denyMoneyRequestForm">
        <h2>Deny request</h2>
        <p class="helper">Add a note so the leader knows what to change before resubmitting.</p>
        <label>Reason
          <textarea name="denialNote" required placeholder="What needs to be fixed?"></textarea>
        </label>
        ${modalErrorHtml()}
        <div class="actions"><button class="danger">Deny Request</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "nukeMoneyRequests") {
    return `
      <div class="modal-backdrop"><form class="modal card" id="nukeMoneyRequestsForm" autocomplete="off">
        <h2>Nuke all money requests?</h2>
        <p class="helper">This will delete every money request. Enter your password to confirm.</p>
        ${passwordFieldHtml("password", "Password")}
        ${modalErrorHtml()}
        <div class="actions"><button class="danger">Delete All Money Requests</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

  if (state.modal.type === "forcePasswordSetup") {
    return `
      <div class="modal-backdrop"><form class="modal card" id="passwordSetupForm">
        <h2>Create your password</h2>
        <p class="helper">Your account now requires a password. You will use this for future logins.</p>
        ${passwordFieldHtml("password", "New password", { autocomplete: "new-password", minlength: 8 })}
        ${modalErrorHtml()}
        <div class="actions"><button>Save Password</button></div>
      </form></div>`;
  }

  if (state.modal.type === "forcePinChange") {
    return `
      <div class="modal-backdrop"><form class="modal card" id="pinChangeForm">
        <h2>Choose a new PIN</h2>
        <p class="helper">Your PIN was reset. Please choose a new 4-digit PIN.</p>
        ${passwordFieldHtml("pin", "New PIN", { autocomplete: "one-time-code", inputmode: "numeric", maxlength: 4, pattern: "[0-9]{4}" })}
        <div class="actions"><button>Save PIN</button></div>
      </form></div>`;
  }

  if (state.modal.type === "addSchool" || state.modal.type === "editSchool") {
    const s = state.modal.school || {};
    const isEdit = state.modal.type === "editSchool";
    return `
      <div class="modal-backdrop"><form class="modal card" id="${isEdit ? "editSchoolForm" : "schoolForm"}">
        <h2>${isEdit ? "Edit School" : "Add School"}</h2>
        <div class="grid two">
          <label>School Name <input name="name" required placeholder="Holly Springs" value="${s.name || ""}" /></label>
          <label>School Code <input name="code" required placeholder="OVAHS" value="${s.code || ""}" /></label>
        </div>
        <label>Address <input name="address" value="${s.address || ""}" /></label>
        <label>Phone <input name="phone" value="${s.phone || ""}" /></label>
        <div class="actions">
          <button>${isEdit ? "Save Changes" : "Save School"}</button>
          <button type="button" class="secondary" data-close-modal>Cancel</button>
        </div>
      </form></div>`;
  }

  if (state.modal.type === "addPosition" || state.modal.type === "editPosition") {
    const p = state.modal.position || {};
    const isEdit = state.modal.type === "editPosition";
    return `
      <div class="modal-backdrop"><form class="modal card" id="${isEdit ? "editPositionForm" : "positionForm"}">
        <h2>${isEdit ? "Edit Position" : "Add Position"}</h2>
        <div class="grid two">
          <label>House / Position Name <input name="house" required placeholder="Infant, Toddler, DOSO..." value="${p.house || p.name || ""}" /></label>
          <label>Class Number <input name="classNumber" placeholder="1, 2, 3..." value="${p.classNumber || ""}" /></label>
        </div>
        <p class="helper">Examples: House = Infant and Class Number = 1 becomes "Infant 1". House = DOSO with no class number stays "DOSO".</p>
        <div class="actions">
          <button>${isEdit ? "Save Changes" : "Save Position"}</button>
          ${isEdit ? `<button type="button" class="danger" data-delete-position="${p.id}">Hide</button>` : ""}
          <button type="button" class="secondary" data-close-modal>Cancel</button>
        </div>
      </form></div>`;
  }

  if (state.modal.type === "addRole" || state.modal.type === "editRole") {
    const r = state.modal.role || {};
    const isEdit = state.modal.type === "editRole";
    return `
      <div class="modal-backdrop"><form class="modal card wide-modal" id="${isEdit ? "editRoleForm" : "roleForm"}">
        <h2>${isEdit ? "Edit Role" : "Add Role"}</h2>
        <div class="grid two">
          <label>Role Name <input name="name" required placeholder="DOSO" value="${r.name || ""}" /></label>
          <label>Role Key <input name="key" required placeholder="doso" value="${r.key || ""}" /></label>
        </div>
        <label>Description <input name="description" value="${r.description || ""}" /></label>

        <p class="helper">Use the Permissions tab to assign tools and tool parts to this role.</p>

        <div class="actions">
          <button>${isEdit ? "Save Changes" : "Save Role"}</button>
          ${isEdit ? `<button type="button" class="danger" data-delete-role="${r.id}">Hide</button>` : ""}
          <button type="button" class="secondary" data-close-modal>Cancel</button>
        </div>
      </form></div>`;
  }

  
  

  if (state.modal.type === "bulkBudgetCodes") {
    return `<div class="modal-backdrop"><form class="modal card" id="bulkBudgetCodesForm">
      <h2>Update all budget codes</h2>
      <p class="helper">Apply the same formula and/or rollover setting to ${state.budgetCodes.length} budget codes. Code names, categories and school assignments stay unchanged.</p>
      <label class="check-row"><input type="checkbox" name="applyFormula" checked /> Update formula for all codes</label>
      <div data-budget-formula-editor class="vv-budget-formula-editor">
        <label>Formula <input name="budgetFormula" value="enrollment * 5" /></label>
        <div class="vv-formula-easy-row"><button type="button" class="secondary small" data-formula-template="enrollment * 5">Enrollment × $5</button><button type="button" class="secondary small" data-formula-template="enrollment * 10">Enrollment × $10</button><button type="button" class="secondary small" data-formula-template="500">Fixed $500</button></div>
        <div class="vv-formula-easy-row"><label>Variable <select data-formula-variable><option value="enrollment">Enrollment</option><option value="">Fixed amount</option></select></label><label>Operation <select data-formula-operation><option value="*">× Multiply</option><option value="+">+ Add</option><option value="-">− Subtract</option><option value="/">÷ Divide</option></select></label><label>Amount <input type="number" data-formula-value value="5" min="0" step="any" /></label><button type="button" class="secondary small" data-formula-apply>Use this formula</button></div>
        <p data-formula-preview class="vv-formula-preview">Example with 100 enrolled: $500.00</p>
      </div>
      <label class="check-row"><input type="checkbox" name="applyRollover" checked /> Update rollover for all codes</label>
      <label class="check-row"><input type="checkbox" name="monthlyRollover" checked /> Carry unused funds into the next month</label>
      <p class="helper">This changes existing budget settings. Review before confirming.</p>
      <div class="actions"><button type="submit">Apply to ${state.budgetCodes.length} codes</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
    </form></div>`;
  }
  if (state.modal.type === "addBudgetCode" || state.modal.type === "editBudgetCode") {
    const budgetCode = state.modal.budgetCode || {};
    const isEdit = state.modal.type === "editBudgetCode";

    return `
      <div class="modal-backdrop">
        <form class="modal card" id="${isEdit ? "editBudgetCodeForm" : "budgetCodeForm"}">
          <h2>${isEdit ? "Edit Budget Code" : "Add Budget Code"}</h2>

          <div class="grid two">
            <label>
              Code
              <input name="code" required value="${budgetCode.code || ""}" />
            </label>

            <label>
              Category
              <input name="category" required value="${budgetCode.category || ""}" />
            </label>
          </div>
          <div class="card subtle-card"><h3>Monthly allocation</h3>
            <div data-budget-formula-editor class="vv-budget-formula-editor">
              <label>Budget formula <input name="budgetFormula" autocomplete="off" spellcheck="false" placeholder="enrollment * 5" value="${escapeHtml(budgetCode.budgetFormula || "enrollment * 5")}" /></label>
              <div class="vv-formula-easy">
                <div class="vv-formula-easy-row"><span class="helper">Quick formula</span><button type="button" class="secondary small" data-formula-template="enrollment * 5">Enrollment × $5</button><button type="button" class="secondary small" data-formula-template="enrollment * 10">Enrollment × $10</button><button type="button" class="secondary small" data-formula-template="500">Fixed $500</button></div>
                <div class="vv-formula-easy-row"><label>Variable <select data-formula-variable><option value="enrollment">Enrollment</option><option value="">Fixed amount</option></select></label><label>Operation <select data-formula-operation><option value="*">× Multiply</option><option value="+">+ Add</option><option value="-">− Subtract</option><option value="/">÷ Divide</option></select></label><label>Amount <input type="number" data-formula-value min="0" step="any" value="5" /></label><button type="button" class="secondary small" data-formula-apply>Use this formula</button></div>
                <details><summary>Advanced: build a custom formula</summary><div class="vv-formula-toolbar">
                  <button type="button" class="secondary small" data-formula-insert="enrollment">Enrollment</button>
                  <button type="button" class="secondary small" data-formula-insert="+">+</button>
                  <button type="button" class="secondary small" data-formula-insert="-">−</button>
                  <button type="button" class="secondary small" data-formula-insert="*">×</button>
                  <button type="button" class="secondary small" data-formula-insert="/">÷</button>
                  <button type="button" class="secondary small" data-formula-insert="(">(</button>
                  <button type="button" class="secondary small" data-formula-insert=")">)</button>
                  <label class="vv-formula-amount">Number <input type="number" data-formula-unit min="0" step="any" placeholder="5" /></label>
                  <button type="button" class="secondary small" data-formula-add-unit>Insert number</button>
                  <button type="button" class="secondary small" data-formula-reset>Reset</button>
                </div></details>
              </div>
              <p class="helper">Click buttons to build your formula, or type directly. Enrollment is entered by the DOSO in Leadership → Campus Enrollment.</p>
              <p class="vv-formula-preview" data-formula-preview aria-live="polite"></p>
            </div>
            <label class="check-row"><input type="checkbox" name="monthlyRollover" ${budgetCode.monthlyRollover ? "checked" : ""}/> Carry unused funds into the next month</label>
          </div>
          ${isEdit ? `<div class="card subtle-card"><h3>Current remaining budget</h3><p class="helper">Set the starting remaining balance for each campus this month. This is the amount left now, including this month's allocation. Future months add the new monthly allocation when rollover is on.</p>
            <div class="grid two">${state.schools.filter(sc=>budgetCodeAppliesToSchool(budgetCode,sc.id)).map(sc=>`<label>${escapeHtml(sc.name)} — remaining now
              <input type="number" step="0.01" min="0" name="startingBalance_${escapeHtml(sc.id)}" placeholder="Enter starting balance" value="${budgetCode.startingBalances?.[sc.id]?.remaining ?? ''}"/>
            </label>`).join("")}</div>
            <p class="helper">Changing a starting balance resets its starting point to today. Leave an existing amount unchanged to keep its original starting date.</p>
          </div>` : ""}
          <div class="card subtle-card">
            <label class="check-row"><input type="checkbox" name="allSchools" ${(budgetCode.allSchools !== false) ? "checked" : ""} /> Applies to all schools</label>
            <p class="helper">Uncheck this only when a budget should be limited to specific locations.</p>
            <div class="checkbox-grid compact-school-grid">
              ${state.schools.map(s => `<label><input type="checkbox" name="budgetSchoolIds" value="${s.id}" ${(budgetCode.allSchools !== false || (budgetCode.schoolIds || []).includes(s.id)) ? "checked" : ""} /> ${s.name}</label>`).join("")}
            </div>
          </div>

          ${renderBudgetAccessEditor(budgetCode)}
          <div class="actions">
            <button>${isEdit ? "Save Changes" : "Create Budget Code"}</button>
            ${isEdit ? `<button type="button" class="danger" data-delete-budget-code="${budgetCode.id}">Hide</button>` : ""}
            <button type="button" class="secondary" data-close-modal>Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

if (state.modal.type === "addMoneyRequestType" || state.modal.type === "editMoneyRequestType") {
    const requestType = state.modal.requestType || {};
    const isEdit = state.modal.type === "editMoneyRequestType";
    const fields = requestType.fields || [];

    return `
      <div class="modal-backdrop">
        <form class="modal card wide-modal" id="${isEdit ? "editMoneyRequestTypeForm" : "moneyRequestTypeForm"}">
          <h2>${isEdit ? "Edit Request Type" : "Add Request Type"}</h2>

          <label>
            Request Type Name
            <input name="name" required placeholder="Purchase Order" value="${requestType.name || ""}" />
          </label>

          <div class="request-builder">
            <div class="request-builder-header">
              <h3>Fields</h3>
              <button type="button" class="secondary small" data-add-request-field>Add Field</button>
            </div>

            <div id="requestFieldContainer">
              ${(fields.length ? fields : [{}]).map(field => `
                <div class="request-field-row">
                  <input name="fieldLabel" placeholder="Field Label" value="${field.label || ""}" />

                  <select name="fieldType">
                    <option value="text" ${(field.type || "text") === "text" ? "selected" : ""}>Text</option>
                    <option value="number" ${field.type === "number" ? "selected" : ""}>Number</option>
                    <option value="money" ${field.type === "money" ? "selected" : ""}>Money</option>
                    <option value="date" ${field.type === "date" ? "selected" : ""}>Date</option>
                    <option value="longText" ${field.type === "longText" ? "selected" : ""}>Long Text</option>
                    <option value="dropdown" ${field.type === "dropdown" ? "selected" : ""}>Dropdown</option>
                  </select>

                  <label class="checkbox-inline">
                    <input type="checkbox" name="fieldRequired" ${field.required ? "checked" : ""} />
                    Required
                  </label>

                  <button type="button" class="danger small" data-remove-request-field>Remove</button>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="actions">
            <button>${isEdit ? "Save Changes" : "Create Request Type"}</button>
            ${isEdit ? `<button type="button" class="danger" data-delete-request-type="${requestType.id}">Hide</button>` : ""}
            <button type="button" class="secondary" data-close-modal>Cancel</button>
          </div>
        </form>
      </div>
    `;
  }



  if (state.modal.type === "campusCareSubmit") {
    return `<div class="modal-backdrop"><div class="modal card wide-modal"><div class="tool-heading-row"><h2>Submit a Campus Cares Request</h2><button type="button" class="secondary small" data-close-modal>Close</button></div>${renderCampusCareSubmitForm()}<p class="helper">This window only closes when you submit or click Close, so clicking outside will not erase your progress.</p></div></div>`;
  }
  if (["addCampusCareLocation","editCampusCareLocation"].includes(state.modal.type)) {
    const l = state.modal.location || {}; const isEdit=state.modal.type==="editCampusCareLocation";
    return `<div class="modal-backdrop"><form class="modal card" id="campusCareLocationForm"><h2>${isEdit?'Edit':'Add'} Campus Cares Location</h2><input type="hidden" name="locationId" value="${l.id||''}"><label>Building<input name="building" required value="${escapeHtml(l.building||'')}"></label><label>Sublocations<textarea name="sublocations" rows="6" placeholder="One per line">${escapeHtml((l.sublocations||[]).join('\n'))}</textarea></label><div class="actions"><button>Save Location</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (["addCampusCareStatus","editCampusCareStatus"].includes(state.modal.type)) {
    const st = state.modal.status || {}; const isEdit=state.modal.type==="editCampusCareStatus";
    return `<div class="modal-backdrop"><form class="modal card" id="campusCareStatusForm"><h2>${isEdit?'Edit':'Add'} Campus Cares Status</h2><input type="hidden" name="statusId" value="${st.id||''}"><label>Status Name<input name="name" required value="${escapeHtml(st.name||'')}"></label><label>Highlight Color<input type="color" name="color" value="${st.color||'#fff7cc'}"></label><label>Sort Order<input type="number" name="sortOrder" value="${st.sortOrder||0}"></label><div class="actions"><button>Save Status</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (state.modal.type === "campusCareNotes") {
    const t = state.modal.task || {}; const canManage=hasToolPermission(state.session,"campusCares","manage")||hasFullDevAccess(state.session);
    const statusNotes = campusNoteList(t.statusUpdates||[]);
    const leaderNotes = campusNoteList(t.leaderNotes||[]);
    const bubble = n => `<div class="chat-note ${n.byUid===state.session.uid?'mine':'theirs'}"><div class="chat-note-line"><strong>${escapeHtml(n.byName||'')}</strong><small>${campusShortStamp(n.at)}</small><span>${escapeHtml(n.text||'')}</span></div></div>`;
    return `<div class="modal-backdrop"><div class="modal card extra-wide-modal"><div class="tool-heading-row"><h2>${canManage?'Notes / Status':'Status Updates'}</h2><button type="button" class="secondary small" data-close-modal>Close</button></div><div class="campus-notes-layout"><section class="note-thread"><h3>Status Update</h3><div class="chat-thread">${statusNotes.map(bubble).join('')||'<p class="empty">No status update yet.</p>'}</div>${canManage?`<form id="campusCareNotesForm" class="chat-input-row"><input type="hidden" name="taskId" value="${t.id}"><input name="statusUpdate" placeholder="Replace teacher-visible status update..." autocomplete="off"><input type="hidden" name="leaderNote" value=""><button>Save</button></form>`:''}</section>${canManage?`<section class="note-thread leader-note-thread"><h3>Leader Notes</h3><div class="chat-thread">${leaderNotes.map(bubble).join('')||'<p class="empty">No leader notes yet.</p>'}</div><form id="campusCareLeaderNotesForm" class="chat-input-row"><input type="hidden" name="taskId" value="${t.id}"><input type="hidden" name="statusUpdate" value=""><input name="leaderNote" placeholder="Add leader note..." autocomplete="off"><button>Add</button></form></section>`:''}</div></div></div>`;
  }
  if (state.modal.type === "campusCareAssign") {
    const t = state.modal.task || {};
    return `<div class="modal-backdrop"><form class="modal card" data-campus-assign-form="${t.id}"><div class="tool-heading-row"><h2>Assign Task</h2><button type="button" class="secondary small" data-close-modal>Close</button></div><p class="helper">Choose who this task is assigned to. Only same-location leaders/owners are shown.</p><div class="assign-checklist">${campusLeaderUsers().map(u=>`<label><input type="checkbox" name="assignedToUids" value="${u.uid}" ${(t.assignedToUids||[]).includes(u.uid)?'checked':''}> ${escapeHtml(getUserUsedName(u))}</label>`).join('') || '<div class="empty">No assignable users found for this location.</div>'}</div><div class="actions"><button>Save Assignment</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }

  if (state.modal.type === "addCampusDiscussion") {
    return `<div class="modal-backdrop"><form class="modal card" id="campusDiscussionForm"><h2>Add Ongoing Discussion</h2>${schoolContextField()}<p class="helper">Use this for ongoing issues, recurring conversations, or recommendations that need discussion before becoming a task.</p><label>Short Description / Title<input name="title" required maxlength="120" placeholder="Example: Playground pickup flow"></label><label>Details<textarea name="description" rows="4" required placeholder="What should we talk through?"></textarea></label><div class="actions"><button>Add Discussion</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (state.modal.type === "editCampusDiscussion") {
    const d=state.modal.discussion;
    return `<div class="modal-backdrop"><form class="modal card" id="editCampusDiscussionForm"><h2>Edit Ongoing Discussion</h2><input type="hidden" name="discussionId" value="${escapeHtml(d.id)}"><p class="helper">${escapeHtml(getSchoolNameById(recordSchoolIds(d)[0]))} · School cannot be changed after creation.</p><label>Title<input name="title" maxlength="120" required value="${escapeHtml(d.title||'')}"></label><label>Details<textarea name="description" rows="5" required>${escapeHtml(d.description||'')}</textarea></label><div class="actions"><button type="submit">Save Changes</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (state.modal.type === "removeCampusDiscussion") {
    const d = state.modal.discussion || {};
    return `<div class="modal-backdrop"><form class="modal card" id="removeCampusDiscussionForm"><h2>Remove discussion?</h2><p class="helper">By removing this discussion you are concluding that this discussion is not something that will be addressed right now. You may add a reason if you like.</p><input type="hidden" name="discussionId" value="${d.id||''}"><label>Reason <textarea name="reason" rows="3" placeholder="Optional"></textarea></label><div class="actions"><button class="danger">Remove Discussion</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (state.modal.type === "campusDiscussionToTask") {
    const d = state.modal.discussion || {}; const loc = state.campusCareLocations[0];
    return `<div class="modal-backdrop"><form class="modal card wide-modal" id="campusDiscussionToTaskForm"><h2>Make Campus Cares Task</h2><input type="hidden" name="discussionId" value="${d.id||''}"><label>Task Needed<input name="taskNeeded" required value="${escapeHtml(d.title||'')}"></label><label>Additional Info<textarea name="additionalInfo" rows="3">${escapeHtml((d.description||'') + (d.proposedSolution ? '\n\nProposed solution: ' + d.proposedSolution : ''))}</textarea></label>${sharedSpaceRows.some(x=>x.available&&x.schoolId===recordSchoolIds(d)[0])?sharedCampusFields(recordSchoolIds(d)[0]):`<div class="grid two legacy-space"><label>Building<select name="buildingId" data-campus-building required>${state.campusCareLocations.map(l=>`<option value="${l.id}" ${loc?.id===l.id?'selected':''}>${escapeHtml(l.building)}</option>`).join('')}</select></label><label>Sublocation<select name="sublocation" data-campus-sublocation required>${(loc?.sublocations||[]).map(sl=>`<option>${escapeHtml(sl)}</option>`).join('')}</select></label></div>`}<div class="actions"><button>Create Task</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }
  if (state.modal.type === "nukeCampusCareRequests") {
    return `<div class="modal-backdrop"><form class="modal card" id="nukeCampusCareRequestsForm" autocomplete="off"><h2>Nuke all Campus Cares requests?</h2><p class="helper">This will delete every Campus Cares request. Enter your password to confirm.</p>${passwordFieldHtml("password", "Password")}${modalErrorHtml()}<div class="actions"><button class="danger">Delete All Campus Cares Requests</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
  }

if (state.modal.type === "publicWhatILike") {
    const u=state.modal.user||{};
    const favorites=getWhatILike(u);
    const icons={restaurants:"🍽️",drinks:"🥤",shops:"🛍️",snacks:"🍬",candle:"🕯️",flower:"🌸",color:"🎨",team:"🏆",special:"💛"};
    const cards=WHAT_I_LIKE_FIELDS.filter(([key])=>favorites[key]?.length).map(([key,label])=>`<section class="ova-favorite-card"><div class="ova-favorite-icon" aria-hidden="true">${icons[key]||"♥"}</div><div><h3>${escapeHtml(label)}</h3><div class="ova-favorite-tags">${favorites[key].map(v=>`<span>${escapeHtml(v)}</span>`).join("")}</div></div></section>`).join("");
    return `<div class="modal-backdrop ova-favorites-backdrop"><div class="modal card ova-favorites-modal" role="dialog" aria-modal="true" aria-label="Favorite things about ${escapeHtml(getUserUsedName(u))}">
      <button type="button" class="ova-favorites-close" data-close-modal aria-label="Close favorites">✕</button>
      <div class="ova-favorites-header"><div class="ova-favorites-photo">${u.profileImageData?`<img src="${escapeHtml(u.profileImageData)}" alt="" />`:`<span>${escapeHtml((getUserUsedName(u)||"?").slice(0,1))}</span>`}</div><span class="ova-share-kicker">A LITTLE ABOUT ME</span><h2>${escapeHtml(getUserUsedName(u))}</h2><p>${escapeHtml(u.teamPosition||"Oak Village Academy Team Member")}</p><span class="ova-favorites-heart" aria-hidden="true">♥</span></div>
      <div class="ova-favorites-content"><div class="ova-favorites-intro"><h3>My favorite things <span aria-hidden="true">✿</span></h3><p>Little things that make me smile!</p></div><div class="ova-favorites-grid">${cards||'<p class="ova-share-empty">Favorites coming soon!</p>'}</div></div>
      <div class="ova-favorites-bottom"><button type="button" data-close-modal>Back to our team</button></div>
    </div></div>`;
  }

if (state.modal.type === "coreVoteRound") {
  return renderCoreVoteRoundModal(state.modal.monthKey);
}

if (state.modal.type === "coreNominate") {
  const u = getCoreUser(state.modal.uid);
  return `<div class="modal-backdrop"><form class="modal card wide-modal" id="coreNominationForm"><h2>Nominate ${escapeHtml(getUserUsedName(u)||"Team Member")}</h2><input type="hidden" name="monthKey" value="${escapeHtml(state.modal.monthKey)}" /><input type="hidden" name="candidateUid" value="${escapeHtml(state.modal.uid)}" /><label>Reason<textarea name="reason" required placeholder="Why should this person be Core Count Champion?"></textarea></label><div class="actions"><button>Lock In Nominee</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
}
if (state.modal.type === "coreVote") {
  const u = getCoreUser(state.modal.uid);
  return `<div class="modal-backdrop"><form class="modal card wide-modal" id="coreVoteForm"><h2>Vote for ${escapeHtml(getUserUsedName(u)||"Team Member")}</h2><input type="hidden" name="monthKey" value="${escapeHtml(state.modal.monthKey)}" /><input type="hidden" name="candidateUid" value="${escapeHtml(state.modal.uid)}" /><label>Reason<textarea name="reason" required placeholder="Add your reason for supporting this nominee."></textarea></label><div class="actions"><button>Save Vote</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form></div>`;
}

if (state.modal.type === "selfProfile") {
    const u = state.modal.user || state.session || {};
    const section = state.modal.section || "details";
    const titles = { photo: "Change Profile Photo", usedName: "Edit Preferred Name", birthday: "Edit Birthday", earlyEducationStart: "Edit Early Education Start", education: "Edit Education", story: "Edit Early Education Story", likes: "Edit What I Like" };
    const title = titles[section] || "Edit Personal Details";
    let body = "";
    if (section === "photo") {
      body = `<label>Choose a photo<input name="profilePicture" type="file" accept="image/*" data-user-profile-image-input /></label>
        <div class="profile-preview-row">${u.profileImageData ? `<img class="user-profile-preview" src="${u.profileImageData}" alt="Profile preview" />` : `<div class="user-profile-preview empty">No Photo</div>`}</div>
        ${u.rawProfileImageData ? `<div class="profile-crop-panel" data-profile-crop-panel><div class="profile-crop-stage" data-profile-crop-stage aria-label="Drag photo to position crop"><img src="${u.rawProfileImageData}" alt="Crop preview" data-profile-crop-img draggable="false" /><div class="profile-crop-circle"></div></div><label class="profile-crop-zoom-label">Zoom<input type="range" min="1" max="3" step="0.05" value="${u.cropZoom ?? 1.2}" data-profile-crop-zoom /></label><p class="helper">Drag the photo to reposition it. Adjust zoom if needed, then select Save Changes.</p><div class="actions"><button type="button" class="secondary" data-cancel-profile-crop>Discard New Photo</button></div></div>` : ""}
        <p class="helper">Choose an image, adjust the crop, then save your photo.</p>`;
    } else if (section === "usedName") {
      body = `<label>Preferred Name<input name="usedName" value="${escapeHtml(u.usedName || "")}" placeholder="What should people call you?" /></label>`;
    } else if (section === "birthday") {
      body = renderBirthdayDropdowns(u.birthday || "");
    } else if (section === "earlyEducationStart") {
      body = `<label>Started Working In Early Childhood Education<input name="earlyEducationStart" value="${escapeHtml(u.earlyEducationStart || "")}" placeholder="2018 / August 2018" /></label>`;
    } else if (section === "education") {
      body = renderEducationBuilder(u);
    } else if (section === "story") {
      body = `<label>Why I Chose Early Education<textarea name="whyEarlyEducation" rows="6">${escapeHtml(u.whyEarlyEducation || "")}</textarea></label>`;
    } else if (section === "likes") {
      body = renderWhatILikeFields(u);
    } else {
      body = `<label>Preferred Name<input name="usedName" value="${escapeHtml(u.usedName || "")}" /></label>`;
    }
    return `
      <div class="modal-backdrop"><form class="modal card profile-edit-modal wide-profile-modal" id="selfProfileForm" data-profile-section="${escapeHtml(section)}">
        <h2>${title}</h2>
        <p class="helper">Update this section of your profile.</p>
        ${body}
        <div class="actions sticky-modal-actions"><button>Save Changes</button><button type="button" class="secondary" data-close-modal>Cancel</button></div>
      </form></div>`;
  }

if (state.modal.type === "addUser" || state.modal.type === "editUser") {
    const u = state.modal.user || { roles: ["teacher"], schoolIds: [] };
    const isEdit = state.modal.type === "editUser";
    const selectedSchools = u.schoolIds || [];
    const roleKey = getPrimaryRole(u);
    const isLeaderChecked = roleRequiresPassword(roleKey) || getRosterGroup(u) === "leaders";
    const positionOptions = ["Unassigned", ...state.positions.map(p => p.name).filter(Boolean).filter(name => name !== "Unassigned")];
    if (isEdit) {
      return `
      <div class="modal-backdrop"><form class="modal card profile-edit-modal" id="editUserForm">
        <h2>Edit User</h2><div class="card"><strong>Onboarding progress</strong><p>${scheduleCount(u)} / ${scheduleTasks().length} scheduled activities · ${(u.onboardingPrototypeSteps||[]).length}/5 questionnaire steps</p><details><summary>Coach sessions / completed activities</summary>${canUseSystemAdmin(state.session)||canUseLeadership(state.session)?`<button type="button" data-ob-coach="${escapeHtml(u.uid)}">Join employee’s active activity</button>`:""}${OVA_SCHEDULE.map(d=>`<p>Day ${d.day}: ${d.tasks.filter(t=>!t.breakOnly&&u.onboardingScheduleProgress?.[t.id]).length}/${d.tasks.filter(t=>!t.breakOnly).length}</p>`).join('')}</details></div>
        <div class="grid two">
          <label>First Name <input name="firstName" required value="${u.firstName || ""}" /></label>
          <label>Last Name <input name="lastName" required value="${u.lastName || ""}" /></label>
        </div>
        <label>Used Name <input name="usedName" placeholder="What should people call this person?" value="${u.usedName || ""}" /></label>
        <label>Employee ID <input name="employeeId" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="24" value="${escapeHtml(u.employeeId||'')}" placeholder="Clock-in number (any length)" required></label>
        <label>Team Position
          <select name="teamPosition" required>
            ${positionOptions.map(name => `<option value="${escapeHtml(name)}" ${(u.teamPosition || "Unassigned") === name ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
            ${u.teamPosition && !positionOptions.includes(u.teamPosition) ? `<option value="${escapeHtml(u.teamPosition)}" selected>${escapeHtml(u.teamPosition)}</option>` : ""}
          </select>
        </label>
        <label>Role
          <select name="role" required>
            ${state.roles.length ? state.roles.map(r => `<option value="${r.key}" ${roleKey === r.key ? "selected" : ""}>${r.name}</option>`).join("") : `<option value="teacher">Teacher</option><option value="leader">Leader</option>`}
          </select>
        </label>
        <div>
          <strong>Locations</strong>
          <div class="grid two" style="margin-top:.5rem;">
            ${state.schools.map(school => `<label style="display:flex;align-items:center;gap:.5rem;"><input style="width:auto;" type="checkbox" name="schoolIds" value="${school.id}" ${selectedSchools.includes(school.id) ? "checked" : ""} /> ${school.name} (${school.code})</label>`).join("")}
          </div>
        </div>
        <section class="leader-bio-editor">
          <h3>Teacher Bio — Leader Review</h3>
          <p class="helper">Review the employee’s own explanation below, then write the polished summary that appears on their printable Teacher Bio. The employee’s original response is preserved.</p>
          <div class="leader-bio-source">
            <strong>Why they chose early education (employee response)</strong>
            <p>${escapeHtml(u.whyEarlyEducation || "This employee has not completed their story yet.")}</p>
          </div>
          <label>Official Teacher Bio Summary
            <textarea name="leaderSummary" rows="6" placeholder="Write a warm, professional summary for the printed teacher bio.">${escapeHtml(u.leaderSummary || "")}</textarea>
          </label>
        </section>
        <input type="hidden" name="pin" value="${u.pin || "0000"}" />
        <div class="actions">
          <button>Save Changes</button>
          ${u.pilotEnabled?'<p class="helper">Secure pilot account · password sign-in</p>':`<button type="button" class="secondary" data-reset-pin="${u.uid}">Reset PIN</button>`}
          ${canUseSystemAdmin(state.session)&&!u.pilotEnabled?`<button type="button" class="secondary" data-reset-user-onboarding="${u.uid}">Reset Onboarding (Testing)</button>`:""}
          <button type="button" class="danger" data-delete-user="${u.uid}">${u.pilotEnabled?"Deactivate":"Delete"}</button>
          <button type="button" class="secondary" data-close-modal>Cancel</button>
        </div>
      </form></div>`;
    }
    return `
      <div class="modal-backdrop"><form class="modal card profile-edit-modal" id="userForm" autocomplete="off">
        <h2>Add New Teacher</h2>
        <p class="helper">Only enter the basics here. The rest of the profile will be completed during onboarding.</p>
        <div class="grid two">
          <label>First Name <input name="firstName" required /></label>
          <label>Last Name <input name="lastName" required /></label>
        </div>
        <label>Used Name <input name="usedName" placeholder="What should people call this person?" /></label>
        <label>Employee ID <input name="employeeId" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="24" placeholder="Clock-in number (any length)" required></label>
        <div>
          <strong>Locations</strong>
          <div class="grid two" style="margin-top:.5rem;">
            ${state.schools.map(school => `<label style="display:flex;align-items:center;gap:.5rem;"><input style="width:auto;" type="checkbox" name="schoolIds" value="${school.id}" /> ${school.name} (${school.code})</label>`).join("")}
          </div>
        </div>
        <label class="check-row"><input type="checkbox" name="isLeader" data-new-user-leader-checkbox /> Mark this person as a leader</label>
        <div class="leader-password-box" data-new-user-leader-password hidden>
          <p class="helper">Because this creates a leader account, please re-enter your password.</p>
          ${passwordFieldHtml("leaderPassword", "Your Password", { autocomplete: "new-password" })}
        </div>
        ${modalErrorHtml()}
        <div class="actions">
          <button>Save User</button>
          <button type="button" class="secondary" data-close-modal>Cancel</button>
        </div>
      </form></div>`;
  }

  return "";
}


async function adminLeaderLogin(user, password, stayLoggedIn = false) {
  if (!user?.fakeEmail) {
    throw new Error("This user does not have a fakeEmail saved in Firestore.");
  }

  await applyLoginPersistence(stayLoggedIn);
  setStayLoggedInPreference(stayLoggedIn);
  const cred = await signInWithEmailAndPassword(auth, user.fakeEmail, password);
  const snap = await getDoc(doc(db, "users", cred.user.uid));

  if (!snap.exists()) {
    await signOut(auth);
    throw new Error("This Firebase Auth account does not have a matching users document.");
  }

  const profile = { uid: cred.user.uid, ...snap.data() };

  if (profile.active === false) {
    await signOut(auth);
    throw new Error("This account is inactive.");
  }

  if (!isLeaderOrAdmin(profile)) {
    await signOut(auth);
    throw new Error("This login is only for leaders and system admins.");
  }

  state.session = profile;
  rememberPickedUser(profile);
  state.modal = null;
  state.adminLoginOpen = false;
  await refreshSessionData();
  showToast("Logged in.");
  renderHome();
}


function renderNotificationSettings(){
  state.currentView="notificationSettings";
  const tool = PERMISSION_TOOLS.find(t=>t.key==="notifications");
  const settings = state.session?.notificationSettings || {};
  const rows = (tool?.permissions || []).filter(p=>(!restrictedPilot()||p.key==="moneyRequests")&&notificationAllowedForUser(state.session,p.key)).map(p=>`<label class="notification-setting-row"><input type="checkbox" name="${p.key}" ${settings[p.key]!==false?'checked':''}> <span><strong>${escapeHtml(p.label)}</strong><small>${escapeHtml(p.description)}</small></span></label>`).join("");
  $app.innerHTML = pageShell(`<section class="card"><h2>Notifications</h2><p class="helper">Choose the alerts you want. System Admin controls which notification types each role/position is allowed to choose.</p><form id="notificationSettingsForm" class="stack">${rows || '<div class="empty">No notification options are currently available for your role.</div>'}<div class="actions"><button>Save Notifications</button><button type="button" class="secondary" data-action="home">Back Home</button></div></form></section>${state.toast?`<div class="toast">${state.toast}</div>`:""}`);
}
async function saveNotificationSettings(form){
  const tool = PERMISSION_TOOLS.find(t=>t.key==="notifications");
  const notificationSettings = { ...(state.session?.notificationSettings || {}) };
  (tool?.permissions || []).forEach(p=>{ if(notificationAllowedForUser(state.session,p.key)) notificationSettings[p.key] = !!form.querySelector(`[name="${p.key}"]`)?.checked; });
  if(state.session.pilotEnabled){
    await runTransaction(db,async tx=>{tx.update(doc(db,"users",state.session.uid),{notificationSettings,updatedAt:serverTimestamp()});tx.update(doc(db,"pilotMembers",state.session.uid),{notificationSettings});});
  }else await updateDoc(doc(db,"users",state.session.uid), { notificationSettings, updatedAt: serverTimestamp() });
  state.session = { ...state.session, notificationSettings };
  state.users = state.users.map(u=>u.uid===state.session.uid ? { ...u, notificationSettings } : u);
  syncNotificationRows();showToast("Notification settings saved.");
  renderNotificationSettings();
}


// Photo Print and Edit — local-only workspace, no Firebase image storage.
const PHOTO_PRINT_DB_NAME = "ovaPhotoPrintEditLocal";
const PHOTO_PRINT_STORE = "workspace";
const PHOTO_PRINT_KEY = "current";
const PHOTO_PRINT_PAPER_PORTRAIT_W = 816;
const PHOTO_PRINT_PAPER_PORTRAIT_H = 1056;
function getPhotoPrintPaperW() { return state.photoPrint?.orientation === "landscape" ? PHOTO_PRINT_PAPER_PORTRAIT_H : PHOTO_PRINT_PAPER_PORTRAIT_W; }
function getPhotoPrintPaperH() { return state.photoPrint?.orientation === "landscape" ? PHOTO_PRINT_PAPER_PORTRAIT_W : PHOTO_PRINT_PAPER_PORTRAIT_H; }
const PHOTO_PRINT_DEFAULT_UPLOAD_W = 260;
const PHOTO_PRINT_DEFAULT_UPLOAD_H = 220;

function defaultPhotoPrintState() {
  return { photos: [], texts: [], selectedId: "", selectedIds: [], selectedType: "photo", nextZ: 1, loaded: false, zoom: 0.75, orientation: "portrait", guideRows: 1, guideCols: 1, snapGuides: true, textDefaults: { color: "#111111", size: 32, font: "Arial", align: "center", outlineColor: "#000000", outlineWidth: 0 }, textRibbonPos: { x: 330, y: 92 }, duplicatePrompt: null, snapHint: null, history: [], redo: [], clipboard: null };
}

function openPhotoPrintDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_PRINT_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(PHOTO_PRINT_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePhotoPrintWorkspaceLocal() {
  try {
    const dbi = await openPhotoPrintDb();
    await new Promise((resolve, reject) => {
      const tx = dbi.transaction(PHOTO_PRINT_STORE, "readwrite");
      tx.objectStore(PHOTO_PRINT_STORE).put({ photos: state.photoPrint.photos || [], texts: state.photoPrint.texts || [], selectedType: state.photoPrint.selectedType || "photo", nextZ: state.photoPrint.nextZ || 1, zoom: Number(state.photoPrint.zoom || 0.75), orientation: state.photoPrint.orientation || "portrait", guideRows: Number(state.photoPrint.guideRows || 1), guideCols: Number(state.photoPrint.guideCols || 1), snapGuides: state.photoPrint.snapGuides !== false, textDefaults: state.photoPrint.textDefaults || {}, textRibbonPos: state.photoPrint.textRibbonPos || { x: 330, y: 92 }, savedAt: Date.now() }, PHOTO_PRINT_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    dbi.close();
  } catch (err) {
    console.warn("Photo Print local save skipped", err);
  }
}

async function loadPhotoPrintWorkspace() {
  if (state.photoPrint?.loaded) return;
  state.photoPrint = state.photoPrint || defaultPhotoPrintState();
  try {
    const dbi = await openPhotoPrintDb();
    const data = await new Promise((resolve, reject) => {
      const tx = dbi.transaction(PHOTO_PRINT_STORE, "readonly");
      const req = tx.objectStore(PHOTO_PRINT_STORE).get(PHOTO_PRINT_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    dbi.close();
    if (data?.photos) state.photoPrint = { photos: data.photos || [], texts: data.texts || [], selectedId: "", selectedIds: [], selectedType: "photo", nextZ: data.nextZ || (((data.photos || []).length + (data.texts || []).length || 0) + 1), loaded: true, zoom: Number(data.zoom || state.photoPrint.zoom || 0.75), orientation: data.orientation || "portrait", guideRows: Math.max(1, Math.min(8, Number(data.guideRows || 1))), guideCols: Math.max(1, Math.min(8, Number(data.guideCols || 1))), snapGuides: data.snapGuides !== false, textDefaults: data.textDefaults || { color: "#111111", size: 32, font: "Arial", align: "center", outlineColor: "#000000", outlineWidth: 0 }, textRibbonPos: data.textRibbonPos || { x: 330, y: 92 }, duplicatePrompt: null, snapHint: null, history: [], redo: [], clipboard: null };
    else state.photoPrint.loaded = true;
  } catch (err) {
    console.warn("Photo Print local load skipped", err);
    state.photoPrint.loaded = true;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function getSelectedPhotoPrintItem() {
  return (state.photoPrint.photos || []).find(p => p.id === state.photoPrint.selectedId) || null;
}

function getSelectedPhotoPrintText() {
  return (state.photoPrint.texts || []).find(t => t.id === state.photoPrint.selectedId) || null;
}

function getSelectedPhotoPrintObject() {
  return getSelectedPhotoPrintItem() || getSelectedPhotoPrintText();
}

function getAllPhotoPrintObjects() {
  return [...(state.photoPrint.photos || []), ...(state.photoPrint.texts || [])];
}

function normalizePhotoPrintZLayers() {
  const ordered = getAllPhotoPrintObjects().sort((a,b)=>(a.z||0)-(b.z||0));
  ordered.forEach((item, i) => { item.z = i + 1; });
  state.photoPrint.nextZ = ordered.length + 1;
}

function addPhotoPrintTextBox() {
  const defaults = state.photoPrint.textDefaults || {};
  const id = crypto.randomUUID();
  const text = {
    id,
    text: "Double click to edit",
    x: 90,
    y: 90,
    w: 320,
    h: 90,
    z: ++state.photoPrint.nextZ,
    rotate: 0,
    font: defaults.font || "Arial",
    size: Number(defaults.size || 32),
    color: defaults.color || "#111111",
    background: "transparent",
    align: defaults.align || "center",
    bold: false,
    italic: false,
    underline: false,
    opacity: 1,
    lineHeight: 1.15,
    letterSpacing: 0,
    outlineColor: defaults.outlineColor || "#000000",
    outlineWidth: Number(defaults.outlineWidth || 0)
  };
  state.photoPrint.texts = state.photoPrint.texts || [];
  state.photoPrint.texts.push(text);
  setTimeout(() => { autoSizePhotoTextBox(text); savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); }, 0);
  setPhotoPrintSelection([id], id);
  return text;
}

function renderPhotoTextStyle(t) {
  const fontFamily = String(t.font || "Arial").replace(/[^a-zA-Z0-9 ,'-]/g, "");
  return [
    `font-family:${fontFamily}, sans-serif`,
    `font-size:${Math.max(8, Number(t.size || 32))}px`,
    `color:${t.color || "#111111"}`,
    `background:${t.background || "transparent"}`,
    `text-align:${t.align || "center"}`,
    `font-weight:${t.bold ? 800 : 400}`,
    `font-style:${t.italic ? "italic" : "normal"}`,
    `text-decoration:${t.underline ? "underline" : "none"}`,
    `opacity:${Math.max(0.05, Math.min(1, Number(t.opacity || 1)))}`,
    `line-height:${Math.max(0.75, Number(t.lineHeight || 1.15))}`,
    `letter-spacing:${Number(t.letterSpacing || 0)}px`,
    `-webkit-text-stroke:${Math.max(0, Number(t.outlineWidth || 0))}px ${t.outlineColor || "#000000"}`,
    `text-shadow:${Number(t.outlineWidth || 0) > 0 ? `0 0 ${Math.max(1, Number(t.outlineWidth || 0))}px ${t.outlineColor || "#000000"}` : "none"}`
  ].join(";");
}

function renderPhotoTextToolbar(t) {
  if (!t) return "";
  return `<div class="photo-float-toolbar photo-text-mini-toolbar" style="left:8px;top:-44px;transform:none;">
    <button type="button" title="Bring forward" data-photo-text-layer="up">↑</button>
    <button type="button" title="Send backward" data-photo-text-layer="down">↓</button>
    <button type="button" title="Duplicate" data-photo-text-duplicate>⧉</button>
    <button type="button" title="Delete" data-photo-text-delete>×</button>
  </div>`;
}

function renderPhotoTextRibbon(t) {
  if (!t) return "";
  const fonts = ["Arial", "Georgia", "Times New Roman", "Verdana", "Trebuchet MS", "Comic Sans MS", "Courier New", "Impact"];
  const sizes = [8,10,12,14,16,18,20,24,28,32,36,44,52,64,72,96,120,160];
  const pos = state.photoPrint.textRibbonPos || { x: 330, y: 92 };
  return `<div class="photo-text-ribbon" data-photo-text-ribbon style="left:${Math.max(8, Number(pos.x || 330))}px;top:${Math.max(8, Number(pos.y || 92))}px;">
    <div class="photo-text-ribbon-drag" data-photo-text-ribbon-drag>Text Options <span>drag</span></div>
    <div class="photo-text-ribbon-row">
      <label class="photo-ribbon-text-field">Text <input type="text" value="${escapeHtml(t.text || "")}" data-photo-text-prop="text" /></label>
      <label>Font <select data-photo-text-prop="font">${fonts.map(f => `<option value="${escapeHtml(f)}" ${t.font===f?'selected':''}>${escapeHtml(f)}</option>`).join("")}</select></label>
      <label>Size <select data-photo-text-prop="size">${sizes.map(sz => `<option value="${sz}" ${Number(t.size||32)===sz?'selected':''}>${sz}</option>`).join("")}</select></label>
      <label class="photo-ribbon-color">Color <input type="color" value="${escapeHtml(t.color || '#111111')}" data-photo-text-prop="color"></label>
      <label class="photo-ribbon-color">Highlight <input type="color" value="${String(t.background || '').startsWith('#') ? escapeHtml(t.background) : '#ffffff'}" data-photo-text-prop="background"></label>
      <label class="photo-ribbon-color">Outline <input type="color" value="${escapeHtml(t.outlineColor || '#000000')}" data-photo-text-prop="outlineColor"></label>
      <label>Outline Size <input type="number" min="0" max="20" step="1" value="${Number(t.outlineWidth || 0)}" data-photo-text-prop="outlineWidth"></label>
      <button type="button" class="${t.bold ? 'primary' : 'secondary'} photo-ribbon-icon" title="Bold" data-photo-text-toggle="bold">B</button>
      <button type="button" class="${t.italic ? 'primary' : 'secondary'} photo-ribbon-icon italic" title="Italic" data-photo-text-toggle="italic">I</button>
      <button type="button" class="${t.underline ? 'primary' : 'secondary'} photo-ribbon-icon underline" title="Underline" data-photo-text-toggle="underline">U</button>
      <div class="photo-ribbon-align">
        <button type="button" class="${t.align==='left' ? 'primary' : 'secondary'}" title="Align left" data-photo-text-prop="align" value="left">☰</button>
        <button type="button" class="${t.align==='center' ? 'primary' : 'secondary'}" title="Align center" data-photo-text-prop="align" value="center">☷</button>
        <button type="button" class="${t.align==='right' ? 'primary' : 'secondary'}" title="Align right" data-photo-text-prop="align" value="right">☰</button>
      </div>
      <label>Opacity <input type="range" min="0.05" max="1" step="0.05" value="${Math.max(0.05, Math.min(1, Number(t.opacity || 1)))}" data-photo-text-prop="opacity"></label>
      <label>Line <input type="number" min="0.75" max="3" step="0.05" value="${Number(t.lineHeight || 1.15)}" data-photo-text-prop="lineHeight"></label>
      <label>Spacing <input type="number" min="-10" max="30" step="1" value="${Number(t.letterSpacing || 0)}" data-photo-text-prop="letterSpacing"></label>
      <button type="button" class="secondary" data-photo-text-clear-bg>No Fill</button>
      <button type="button" class="secondary" data-photo-text-duplicate>Duplicate</button>
      <button type="button" class="danger" data-photo-text-delete>Delete</button>
    </div>
  </div>`;
}

function renderPhotoTextEditor(t) {
  if (!t) return "";
  return `<div class="photo-text-settings">
    <label>Text<textarea data-photo-text-prop="text" rows="3">${escapeHtml(t.text || "")}</textarea></label>
    <div class="photo-text-grid">
      <label>Font<select data-photo-text-prop="font"><option ${t.font==='Arial'?'selected':''}>Arial</option><option ${t.font==='Georgia'?'selected':''}>Georgia</option><option ${t.font==='Times New Roman'?'selected':''}>Times New Roman</option><option ${t.font==='Verdana'?'selected':''}>Verdana</option><option ${t.font==='Trebuchet MS'?'selected':''}>Trebuchet MS</option><option ${t.font==='Comic Sans MS'?'selected':''}>Comic Sans MS</option></select></label>
      <label>Size<input type="number" min="8" max="180" step="1" value="${Number(t.size || 32)}" data-photo-text-prop="size"></label>
      <label>Color<input type="color" value="${escapeHtml(t.color || '#111111')}" data-photo-text-prop="color"></label>
      <label>Background<input type="color" value="${String(t.background || '').startsWith('#') ? escapeHtml(t.background) : '#ffffff'}" data-photo-text-prop="background"></label>
      <label>Opacity<input type="range" min="0.05" max="1" step="0.05" value="${Math.max(0.05, Math.min(1, Number(t.opacity || 1)))}" data-photo-text-prop="opacity"></label>
      <label>Align<select data-photo-text-prop="align"><option value="left" ${t.align==='left'?'selected':''}>Left</option><option value="center" ${t.align==='center'?'selected':''}>Center</option><option value="right" ${t.align==='right'?'selected':''}>Right</option></select></label>
      <label>Line Height<input type="number" min="0.75" max="3" step="0.05" value="${Number(t.lineHeight || 1.15)}" data-photo-text-prop="lineHeight"></label>
      <label>Spacing<input type="number" min="-10" max="30" step="1" value="${Number(t.letterSpacing || 0)}" data-photo-text-prop="letterSpacing"></label>
      <label>Outline<input type="color" value="${escapeHtml(t.outlineColor || '#000000')}" data-photo-text-prop="outlineColor"></label>
      <label>Outline Size<input type="number" min="0" max="20" step="1" value="${Number(t.outlineWidth || 0)}" data-photo-text-prop="outlineWidth"></label>
    </div>
    <div class="photo-text-button-row">
      <button type="button" class="${t.bold ? 'primary' : 'secondary'}" data-photo-text-toggle="bold">Bold</button>
      <button type="button" class="${t.italic ? 'primary' : 'secondary'}" data-photo-text-toggle="italic">Italic</button>
      <button type="button" class="${t.underline ? 'primary' : 'secondary'}" data-photo-text-toggle="underline">Underline</button>
      <button type="button" class="secondary" data-photo-text-clear-bg>No Background</button>
    </div>
  </div>`;
}

function movePhotoPrintAnyLayer(id, direction) {
  normalizePhotoPrintZLayers();
  const ordered = getAllPhotoPrintObjects().sort((a,b)=>(a.z||0)-(b.z||0));
  const idx = ordered.findIndex(x => x.id === id);
  if (idx < 0) return;
  const swapIdx = direction === "up" ? Math.min(ordered.length - 1, idx + 1) : Math.max(0, idx - 1);
  if (swapIdx === idx) return;
  const a = ordered[idx], b = ordered[swapIdx], z = a.z;
  a.z = b.z; b.z = z;
  normalizePhotoPrintZLayers();
}

function renderPhotoFilterEditor(p) {
  if (!p) return "";
  return `<div class="photo-filter-panel">
    <h4>Filters</h4>
    <p class="helper">Right-click this image in the image list for Add Filter, or use chroma key here.</p>
    <div class="photo-text-grid">
      <label>Key Color<input type="color" value="${escapeHtml(p.chromaKeyColor || '#00ff00')}" data-photo-filter-color></label>
      <label>Tolerance<input type="range" min="1" max="180" step="1" value="${Number(p.chromaKeyTolerance || 70)}" data-photo-filter-tolerance></label>
    </div>
    <div class="photo-text-button-row"><button type="button" data-photo-apply-chroma>Apply Chroma Key</button>${p.originalSrc ? `<button type="button" class="secondary" data-photo-reset-filter>Reset Filter</button>` : ""}</div>
  </div>`;
}

async function applyPhotoChromaKey(p, color = '#00ff00', tolerance = 70) {
  if (!p) return;
  const src = p.originalSrc || p.src;
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const hex = String(color || '#00ff00').replace('#','');
  const r = parseInt(hex.slice(0,2), 16), g = parseInt(hex.slice(2,4), 16), b = parseInt(hex.slice(4,6), 16);
  const tol = Number(tolerance || 70);
  for (let i = 0; i < data.data.length; i += 4) {
    const dr = data.data[i] - r, dg = data.data[i+1] - g, db = data.data[i+2] - b;
    if (Math.sqrt(dr*dr + dg*dg + db*db) <= tol) data.data[i+3] = 0;
  }
  ctx.putImageData(data, 0, 0);
  p.originalSrc = p.originalSrc || p.src;
  p.src = canvas.toDataURL('image/png');
  p.chromaKeyColor = color;
  p.chromaKeyTolerance = tol;
}

function normalizePhotoPrintLayers() {
  const ordered = [...(state.photoPrint.photos || [])].sort((a,b)=>(a.z||0)-(b.z||0));
  ordered.forEach((p, i) => { p.z = i + 1; });
  state.photoPrint.nextZ = ordered.length + 1;
}

function movePhotoPrintLayer(id, direction) {
  const photos = state.photoPrint.photos || [];
  normalizePhotoPrintLayers();
  const ordered = [...photos].sort((a,b)=>(a.z||0)-(b.z||0));
  const idx = ordered.findIndex(p => p.id === id);
  if (idx < 0) return;
  const swapIdx = direction === "up" ? Math.min(ordered.length - 1, idx + 1) : Math.max(0, idx - 1);
  if (swapIdx === idx) return;
  const a = ordered[idx];
  const b = ordered[swapIdx];
  const az = a.z;
  a.z = b.z;
  b.z = az;
  normalizePhotoPrintLayers();
}

function movePhotoPrintLayerTo(id, topIndex) {
  const photos = state.photoPrint.photos || [];
  normalizePhotoPrintLayers();
  const topOrdered = [...photos].sort((a,b)=>(b.z||0)-(a.z||0));
  const item = topOrdered.find(p => p.id === id);
  if (!item) return;
  const remaining = topOrdered.filter(p => p.id !== id);
  const idx = Math.max(0, Math.min(remaining.length, Number(topIndex || 0)));
  remaining.splice(idx, 0, item);
  remaining.slice().reverse().forEach((p, i) => { p.z = i + 1; });
  state.photoPrint.nextZ = photos.length + 1;
}

function getPhotoPrintBaseDims(p) {
  const nativeW = Number(p.nativeW || 0);
  const nativeH = Number(p.nativeH || 0);
  if (!nativeW || !nativeH) return { w: Number(p.w || 220), h: Number(p.h || 160) };
  const maxW = 260, maxH = 220;
  const scale = Math.min(maxW / nativeW, maxH / nativeH, 1);
  return { w: Math.max(40, Math.round(nativeW * scale)), h: Math.max(40, Math.round(nativeH * scale)) };
}

function photoPrintHasCrop(p) {
  return !!(Number(p.cropL || 0) || Number(p.cropT || 0) || Number(p.cropR || 0) || Number(p.cropB || 0));
}

function clampPhotoPrintNumber(value, min, max) {
  return Math.max(min, Math.min(max, Number(value || 0)));
}

function renderPhotoPrintResetButtons(p) {
  if (!p || state.photoPrint.cropMode) return "";
  const base = getPhotoPrintBaseDims(p);
  const buttons = [];
  if (photoPrintHasCrop(p)) buttons.push(`<button type="button" data-photo-reset="crop">Reset Crop</button>`);
  if (Math.abs(Number(p.rotate || 0)) % 360) buttons.push(`<button type="button" data-photo-reset="rotation">Reset Rotation</button>`);
  if (Math.abs(Number(p.w || 0) - base.w) > 1 || Math.abs(Number(p.h || 0) - base.h) > 1) buttons.push(`<button type="button" data-photo-reset="size">Reset Size</button>`);
  if (getPhotoPrintSelectedGuideCell(p)) {
    buttons.push(`<button type="button" data-photo-fit="width">Fit to Width</button>`);
    buttons.push(`<button type="button" data-photo-fit="height">Fit to Height</button>`);
  }
  if (!buttons.length) return "";
  const paperW = getPhotoPrintPaperW();
  const paperH = getPhotoPrintPaperH();
  const margin = 8;
  const estimatedW = 138;
  const estimatedH = Math.max(38, buttons.length * 40);
  let absLeft = Number(p.x || 0) + Number(p.w || 0) + 42;
  let absTop = Number(p.y || 0) + 32;
  absLeft = clampPhotoPrintNumber(absLeft, margin, paperW - estimatedW - margin);
  absTop = clampPhotoPrintNumber(absTop, margin, paperH - estimatedH - margin);
  const relLeft = Math.round(absLeft - Number(p.x || 0));
  const relTop = Math.round(absTop - Number(p.y || 0));
  return `<div class="photo-reset-float" style="left:${relLeft}px;top:${relTop}px;">${buttons.join("")}</div>`;
}

function renderPhotoPrintFloatToolbar(p) {
  if (!p) return "";
  const buttons = state.photoPrint.cropMode
    ? `<button type="button" data-photo-crop-toggle>Done</button>`
    : `<button type="button" data-photo-crop-toggle>Crop</button><button type="button" title="Bring forward" data-photo-layer="up">↑</button><button type="button" title="Send backward" data-photo-layer="down">↓</button><button type="button" title="Duplicate" data-photo-duplicate>⧉</button><button type="button" title="Delete" data-photo-delete>×</button>`;
  const paperW = getPhotoPrintPaperW();
  const margin = 8;
  const estimatedW = state.photoPrint.cropMode ? 76 : 224;
  let absLeft = Number(p.x || 0) + Number(p.w || 0) / 2 - estimatedW / 2;
  absLeft = clampPhotoPrintNumber(absLeft, margin, paperW - estimatedW - margin);
  const relLeft = Math.round(absLeft - Number(p.x || 0));
  const relTop = Number(p.y || 0) < 54 ? Math.round(Number(p.h || 0) + 10) : -44;
  return `<div class="photo-float-toolbar" style="left:${relLeft}px;top:${relTop}px;transform:none;">${buttons}</div>`;
}

function getPhotoPrintDisplayName(p, index = 0) {
  return `Image ${Number(index || 0) + 1}`;
}

function getPhotoPrintSelectedGuideCell(item) {
  if (!item) return null;
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  if (rows <= 1 && cols <= 1) return null;
  const paperW = getPhotoPrintPaperW();
  const paperH = getPhotoPrintPaperH();
  const centerX = Number(item.x || 0) + Number(item.w || 0) / 2;
  const centerY = Number(item.y || 0) + Number(item.h || 0) / 2;
  if (centerX < 0 || centerY < 0 || centerX > paperW || centerY > paperH) return null;
  const cellW = paperW / cols;
  const cellH = paperH / rows;
  const col = Math.max(0, Math.min(cols - 1, Math.floor(centerX / cellW)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor(centerY / cellH)));
  return { x: col * cellW, y: row * cellH, w: cellW, h: cellH, row, col };
}

function fitPhotoPrintSelectedToGuide(kind) {
  const item = getSelectedPhotoPrintItem();
  const cell = getPhotoPrintSelectedGuideCell(item);
  if (!item || !cell) return false;
  const ratio = Math.max(0.05, Number(item.h || 1) / Math.max(1, Number(item.w || 1)));
  if (kind === "width") {
    item.w = Math.max(30, cell.w);
    item.h = Math.max(30, item.w * ratio);
  } else {
    item.h = Math.max(30, cell.h);
    item.w = Math.max(30, item.h / ratio);
  }
  item.x = cell.x + (cell.w - item.w) / 2;
  item.y = cell.y + (cell.h - item.h) / 2;
  return true;
}

function getPhotoPrintCropBounds(p) {
  const l = Math.max(0, Math.min(90, Number(p.cropL || 0)));
  const t = Math.max(0, Math.min(90, Number(p.cropT || 0)));
  const r = Math.max(0, Math.min(90 - l, Number(p.cropR || 0)));
  const b = Math.max(0, Math.min(90 - t, Number(p.cropB || 0)));
  return { l, t, r, b, visibleW: Math.max(5, 100 - l - r), visibleH: Math.max(5, 100 - t - b) };
}

function getPhotoPrintImgStyle(p, showFull = false) {
  if (showFull) return `width:100%;height:100%;left:0;top:0;object-fit:fill;background:rgba(255,255,255,.68);opacity:.78;`;
  const { l, t, visibleW, visibleH } = getPhotoPrintCropBounds(p);
  if (l === 0 && t === 0 && Number(p.cropR || 0) === 0 && Number(p.cropB || 0) === 0) return `width:100%;height:100%;left:0;top:0;object-fit:fill;`;
  return `width:${10000 / visibleW}%;height:${10000 / visibleH}%;left:${-(l * 100 / visibleW)}%;top:${-(t * 100 / visibleH)}%;object-fit:fill;`;
}

function renderPhotoPrintCropBox(p) {
  const { l, t, visibleW, visibleH } = getPhotoPrintCropBounds(p);
  return `<div class="photo-crop-keep-box" data-photo-crop-box style="left:${l}%;top:${t}%;width:${visibleW}%;height:${visibleH}%;">
    <span class="photo-crop-handle crop-n" data-photo-crop-handle="n"></span><span class="photo-crop-handle crop-s" data-photo-crop-handle="s"></span><span class="photo-crop-handle crop-e" data-photo-crop-handle="e"></span><span class="photo-crop-handle crop-w" data-photo-crop-handle="w"></span><span class="photo-crop-handle crop-nw" data-photo-crop-handle="nw"></span><span class="photo-crop-handle crop-ne" data-photo-crop-handle="ne"></span><span class="photo-crop-handle crop-sw" data-photo-crop-handle="sw"></span><span class="photo-crop-handle crop-se" data-photo-crop-handle="se"></span>
  </div>`;
}

function renderPhotoPrintLayerList() {
  const photos = [...(state.photoPrint.photos || [])].sort((a,b)=>(b.z||0)-(a.z||0));
  if (!photos.length) return `<div class="empty small-empty">Upload photos to start.</div>`;
  return photos.map((p, i) => {
    const displayName = getPhotoPrintDisplayName(p, i);
    return `<div class="photo-layer-row ${p.id === state.photoPrint.selectedId ? "active" : ""}" data-photo-select="${p.id}" data-photo-context-filter="${p.id}" title="Right-click to add a filter">
      <img src="${p.src}" alt="" />
      ${p.originalSrc ? `<span class="photo-filter-badge" title="Filter applied">◐</span>` : ""}
      <button type="button" class="photo-layer-name" data-photo-select="${p.id}"><span>${escapeHtml(displayName)}</span><small>${p.originalSrc ? 'Filtered • ' : ''}Layer ${p.z || 1}</small></button>
    </div>`;
  }).join("");
}


function renderPhotoContextMenu() {
  const menu = state.photoPrint?.contextMenu;
  if (!menu || state.currentView !== "photoPrint") return "";
  const item = (state.photoPrint.photos || []).find(p => p.id === menu.id);
  return `<div class="photo-custom-context-menu" style="left:${Math.max(8, Number(menu.x || 8))}px;top:${Math.max(8, Number(menu.y || 8))}px;" data-photo-context-menu>
    <button type="button" class="photo-context-parent">Add filter <span>›</span></button>
    <div class="photo-context-submenu">
      <button type="button" data-photo-context-chroma="${escapeHtml(menu.id || "")}">Chroma key</button>
    </div>
    ${item?.originalSrc ? `<button type="button" data-photo-context-remove-filter="${escapeHtml(menu.id || "")}">Remove filter</button>` : ""}
  </div>`;
}

function renderPhotoPrintGuides() {
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  const parts = [];
  for (let i = 1; i < cols; i++) parts.push(`<span class="photo-guide-line photo-guide-v" style="left:${(i / cols) * 100}%"></span>`);
  for (let i = 1; i < rows; i++) parts.push(`<span class="photo-guide-line photo-guide-h" style="top:${(i / rows) * 100}%"></span>`);
  return parts.length ? `<div class="photo-guide-layer" aria-hidden="true">${parts.join("")}</div>` : "";
}


function photoPrintSnapshot() {
  return JSON.stringify({ photos: state.photoPrint.photos || [], texts: state.photoPrint.texts || [], nextZ: state.photoPrint.nextZ || 1 });
}
function restorePhotoPrintSnapshot(raw) {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    state.photoPrint.photos = data.photos || [];
    state.photoPrint.texts = data.texts || [];
    state.photoPrint.nextZ = data.nextZ || (((data.photos||[]).length + (data.texts||[]).length) + 1);
    setPhotoPrintSelection([]);
    state.photoPrint.snapHint = null;
    return true;
  } catch (err) { console.warn("Photo history restore failed", err); return false; }
}
function pushPhotoPrintHistory() {
  if (!state.photoPrint) return;
  const snap = photoPrintSnapshot();
  state.photoPrint.history = state.photoPrint.history || [];
  if (state.photoPrint.history.at(-1) !== snap) state.photoPrint.history.push(snap);
  if (state.photoPrint.history.length > 60) state.photoPrint.history.shift();
  state.photoPrint.redo = [];
}
function undoPhotoPrint() {
  const stack = state.photoPrint.history || [];
  if (!stack.length) return false;
  state.photoPrint.redo = state.photoPrint.redo || [];
  state.photoPrint.redo.push(photoPrintSnapshot());
  return restorePhotoPrintSnapshot(stack.pop());
}
function redoPhotoPrint() {
  const stack = state.photoPrint.redo || [];
  if (!stack.length) return false;
  state.photoPrint.history = state.photoPrint.history || [];
  state.photoPrint.history.push(photoPrintSnapshot());
  return restorePhotoPrintSnapshot(stack.pop());
}
function autoSizePhotoTextBox(t) {
  if (!t) return;
  const meas = document.createElement('div');
  meas.style.position = 'fixed';
  meas.style.left = '-10000px';
  meas.style.top = '-10000px';
  meas.style.visibility = 'hidden';
  meas.style.whiteSpace = 'pre';
  meas.style.wordBreak = 'normal';
  meas.style.boxSizing = 'border-box';
  meas.style.padding = '6px';
  meas.style.fontFamily = `${String(t.font || 'Arial').replace(/[^a-zA-Z0-9 ,'-]/g, '')}, sans-serif`;
  meas.style.fontSize = `${Math.max(8, Number(t.size || 32))}px`;
  meas.style.fontWeight = t.bold ? '800' : '400';
  meas.style.fontStyle = t.italic ? 'italic' : 'normal';
  meas.style.lineHeight = String(Math.max(0.75, Number(t.lineHeight || 1.15)));
  meas.style.letterSpacing = `${Number(t.letterSpacing || 0)}px`;
  meas.textContent = t.text || 'Text';
  document.body.appendChild(meas);
  const pad = Math.max(14, Math.ceil(Number(t.size || 32) * 0.35));
  t.w = Math.ceil(Math.max(28, Math.min(760, meas.scrollWidth + pad)));
  t.h = Math.ceil(Math.max(22, Math.min(760, meas.scrollHeight + 8)));
  meas.remove();
}
function deletePhotoPrintSelection() {
  const ids = new Set(getPhotoPrintSelectedIds());
  if (!ids.size) return false;
  pushPhotoPrintHistory();
  state.photoPrint.photos = (state.photoPrint.photos || []).filter(p => !ids.has(p.id));
  state.photoPrint.texts = (state.photoPrint.texts || []).filter(t => !ids.has(t.id));
  setPhotoPrintSelection([]);
  return true;
}
function copyPhotoPrintSelectionToClipboard(cut = false) {
  const items = getPhotoPrintSelectionItems();
  if (!items.length) return false;
  const bounds = getPhotoPrintSelectionBounds(items);
  state.photoPrint.clipboard = { items: items.map(({kind,item}) => ({ kind, item: JSON.parse(JSON.stringify(item)) })), bounds };
  if (cut) deletePhotoPrintSelection();
  return true;
}
function pastePhotoPrintClipboard() {
  const clip = state.photoPrint.clipboard;
  if (!clip?.items?.length) return false;
  pushPhotoPrintHistory();
  const newIds = [];
  clip.items.forEach(({kind,item}) => {
    const copy = { ...JSON.parse(JSON.stringify(item)), id: crypto.randomUUID(), x: Number(item.x||0) + 24, y: Number(item.y||0) + 24, z: ++state.photoPrint.nextZ, isEditing: false };
    if (kind === 'photo') { copy.name = `${getPhotoPrintDisplayName(item,0)} copy`; state.photoPrint.photos.push(copy); }
    else state.photoPrint.texts.push(copy);
    newIds.push(copy.id);
  });
  setPhotoPrintSelection(newIds);
  return true;
}
function getPhotoPrintObjectSnapTargets(skipIds = new Set()) {
  const xTargets = [], yTargets = [];
  [...(state.photoPrint.photos||[]), ...(state.photoPrint.texts||[])].forEach(item => {
    if (skipIds.has(item.id)) return;
    const x = Number(item.x||0), y = Number(item.y||0), w = Number(item.w||1), h = Number(item.h||1);
    xTargets.push(x, x + w/2, x + w);
    yTargets.push(y, y + h/2, y + h);
  });
  return { xTargets, yTargets };
}
function snapPhotoPrintAxisWithTargets(pos, size, targets, threshold = 14) {
  const anchors = [0, size/2, size];
  let best = { pos, d: Infinity, target: null, anchor: null };
  targets.forEach(target => anchors.forEach(anchor => {
    const candidate = target - anchor;
    const d = Math.abs(pos - candidate);
    if (d < best.d) best = { pos: candidate, d, target, anchor };
  }));
  return best.d <= threshold ? best : { pos, d: Infinity, target: null, anchor: null };
}

function getPhotoPrintSnapTargets(total, count) {
  count = Math.max(1, Math.min(8, Number(count || 1)));
  const targets = [0, total / 2, total];
  for (let i = 1; i < count; i++) targets.push(total * i / count);      // guide lines / cell edges
  for (let i = 0; i < count; i++) targets.push(total * (i + 0.5) / count); // cell centers
  return Array.from(new Set(targets.map(x => Math.round(x * 1000) / 1000)));
}

function snapPhotoPrintAxis(pos, size, total, count, threshold = 14) {
  const targets = getPhotoPrintSnapTargets(total, count);
  const anchors = [0, size / 2, size]; // left/center/right or top/center/bottom of the photo
  let best = { pos, d: Infinity };
  targets.forEach(target => {
    anchors.forEach(anchor => {
      const candidate = target - anchor;
      const d = Math.abs(pos - candidate);
      if (d < best.d) best = { pos: candidate, d };
    });
  });
  return best.d <= threshold ? best.pos : pos;
}

function snapPhotoPrintPosition(item, x, y) {
  if (state.photoPrint.snapGuides === false) { state.photoPrint.snapHint = null; return { x, y }; }
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  const itemW = Number(item.w || 0);
  const itemH = Number(item.h || 0);
  const skip = new Set(getPhotoPrintSelectedIds());
  const obj = getPhotoPrintObjectSnapTargets(skip);
  const xTargets = [...getPhotoPrintSnapTargets(getPhotoPrintPaperW(), cols), ...obj.xTargets];
  const yTargets = [...getPhotoPrintSnapTargets(getPhotoPrintPaperH(), rows), ...obj.yTargets];
  const sx = snapPhotoPrintAxisWithTargets(x, itemW, xTargets);
  const sy = snapPhotoPrintAxisWithTargets(y, itemH, yTargets);
  state.photoPrint.snapHint = (sx.target !== null || sy.target !== null) ? {
    x: sx.target !== null ? sx.target : null,
    y: sy.target !== null ? sy.target : null,
    itemX: sx.pos,
    itemY: sy.pos
  } : null;
  return { x: sx.pos, y: sy.pos };
}


function getPhotoPrintSelectedIds() {
  const ids = Array.isArray(state.photoPrint.selectedIds) ? state.photoPrint.selectedIds.filter(Boolean) : [];
  if (!ids.length && state.photoPrint.selectedId) ids.push(state.photoPrint.selectedId);
  const valid = new Set([...(state.photoPrint.photos || []).map(p => p.id), ...(state.photoPrint.texts || []).map(t => t.id)]);
  return Array.from(new Set(ids.filter(id => valid.has(id))));
}
function setPhotoPrintSelection(ids, activeId = "") {
  const clean = Array.from(new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean)));
  state.photoPrint.selectedIds = clean;
  state.photoPrint.selectedId = activeId || clean.at(-1) || "";
  const active = getPhotoPrintAnyItem(state.photoPrint.selectedId);
  state.photoPrint.selectedType = active?.kind || "";
}
function getPhotoPrintAnyItem(id) {
  const photo = (state.photoPrint.photos || []).find(p => p.id === id);
  if (photo) return { kind: "photo", item: photo };
  const text = (state.photoPrint.texts || []).find(t => t.id === id);
  if (text) return { kind: "text", item: text };
  return null;
}
function getPhotoPrintSelectionItems() {
  return getPhotoPrintSelectedIds().map(id => getPhotoPrintAnyItem(id)).filter(Boolean);
}
function getPhotoPrintSelectionBounds(items = getPhotoPrintSelectionItems()) {
  if (!items.length) return null;
  const boxes = items.map(({ item }) => ({ x:Number(item.x||0), y:Number(item.y||0), w:Number(item.w||1), h:Number(item.h||1) }));
  const minX = Math.min(...boxes.map(b => b.x));
  const minY = Math.min(...boxes.map(b => b.y));
  const maxX = Math.max(...boxes.map(b => b.x + b.w));
  const maxY = Math.max(...boxes.map(b => b.y + b.h));
  return { x:minX, y:minY, w:Math.max(1, maxX-minX), h:Math.max(1, maxY-minY), cx:(minX+maxX)/2, cy:(minY+maxY)/2 };
}
function getPhotoPrintGridCells() {
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  const w = getPhotoPrintPaperW() / cols;
  const h = getPhotoPrintPaperH() / rows;
  const cells = [];
  for (let r=0; r<rows; r++) for (let c=0; c<cols; c++) cells.push({ r, c, x:c*w, y:r*h, w, h, cx:c*w+w/2, cy:r*h+h/2 });
  return cells;
}
function photoPrintCellForPoint(x, y) {
  return getPhotoPrintGridCells().find(cell => x >= cell.x && x < cell.x + cell.w && y >= cell.y && y < cell.y + cell.h) || getPhotoPrintGridCells()[0];
}
function photoPrintCellHasItem(cell, ignoreIds = new Set()) {
  return [...(state.photoPrint.photos||[]), ...(state.photoPrint.texts||[])].some(item => {
    if (ignoreIds.has(item.id)) return false;
    const cx = Number(item.x||0) + Number(item.w||1)/2;
    const cy = Number(item.y||0) + Number(item.h||1)/2;
    return cx >= cell.x && cx < cell.x + cell.w && cy >= cell.y && cy < cell.y + cell.h;
  });
}
function copyPhotoPrintSelectionIntoCell(items, bounds, sourceCell, targetCell, suffix = "copy") {
  const margin = 10;
  const scale = Math.min((targetCell.w - margin*2) / Math.max(1, bounds.w), (targetCell.h - margin*2) / Math.max(1, bounds.h), 1);
  const groupW = bounds.w * scale;
  const groupH = bounds.h * scale;
  const baseX = targetCell.x + (targetCell.w - groupW) / 2;
  const baseY = targetCell.y + (targetCell.h - groupH) / 2;
  const newIds = [];
  items.forEach(({ kind, item }) => {
    const copy = { ...item, id: crypto.randomUUID(), x: baseX + (Number(item.x||0) - bounds.x) * scale, y: baseY + (Number(item.y||0) - bounds.y) * scale, w: Math.max(kind === "text" ? 30 : 40, Number(item.w||1) * scale), h: Math.max(kind === "text" ? 20 : 40, Number(item.h||1) * scale), z: ++state.photoPrint.nextZ };
    if (kind === "photo") { copy.name = `${getPhotoPrintDisplayName(item, 0)} ${suffix}`; state.photoPrint.photos.push(copy); }
    else { copy.isEditing = false; state.photoPrint.texts.push(copy); }
    newIds.push(copy.id);
  });
  return newIds;
}
function openPhotoPrintDuplicatePrompt() {
  const items = getPhotoPrintSelectionItems();
  if (!items.length) return;
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  if (rows > 1 || cols > 1) {
    state.photoPrint.duplicatePrompt = { open: true };
    renderPhotoPrintTool();
  } else {
    duplicatePhotoPrintSelectionSmart('once');
  }
}
async function duplicatePhotoPrintSelectionSmart(mode = 'once') {
  const items = getPhotoPrintSelectionItems();
  if (!items.length) return;
  pushPhotoPrintHistory();
  const bounds = getPhotoPrintSelectionBounds(items);
  if (!bounds) return;
  const rows = Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)));
  const cols = Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)));
  const hasGrid = rows > 1 || cols > 1;
  let newIds = [];
  if (hasGrid) {
    const sourceCell = photoPrintCellForPoint(bounds.cx, bounds.cy);
    if (mode === 'fill') {
      const removeIds = new Set(items.map(x => x.item.id));
      state.photoPrint.photos = (state.photoPrint.photos || []).filter(p => !removeIds.has(p.id));
      state.photoPrint.texts = (state.photoPrint.texts || []).filter(t => !removeIds.has(t.id));
      getPhotoPrintGridCells().forEach((cell, i) => { newIds.push(...copyPhotoPrintSelectionIntoCell(items, bounds, sourceCell, cell, `copy ${i+1}`)); });
    } else {
      const ignore = new Set(items.map(x => x.item.id));
      const firstEmpty = getPhotoPrintGridCells().find(cell => !photoPrintCellHasItem(cell, ignore) && !(cell.r === sourceCell.r && cell.c === sourceCell.c));
      if (firstEmpty) newIds.push(...copyPhotoPrintSelectionIntoCell(items, bounds, sourceCell, firstEmpty, 'copy'));
    }
  }
  if (!newIds.length) {
    items.forEach(({ kind, item }) => {
      const copy = { ...JSON.parse(JSON.stringify(item)), id: crypto.randomUUID(), x: Number(item.x||0) + 24, y: Number(item.y||0) + 24, z: ++state.photoPrint.nextZ, isEditing: false };
      if (kind === 'photo') { copy.name = `${getPhotoPrintDisplayName(item, 0)} copy`; state.photoPrint.photos.push(copy); }
      else state.photoPrint.texts.push(copy);
      newIds.push(copy.id);
    });
  }
  state.photoPrint.duplicatePrompt = null;
  setPhotoPrintSelection(newIds);
  await savePhotoPrintWorkspaceLocal();
  renderPhotoPrintTool();
}
function renderPhotoPrintDuplicatePrompt() {
  if (!state.photoPrint?.duplicatePrompt) return '';
  return `<div class="modal-backdrop photo-duplicate-backdrop"><div class="modal card photo-duplicate-modal"><h2>Duplicate selected item${getPhotoPrintSelectedIds().length > 1 ? 's' : ''}</h2><p class="helper">Would you like to fill every grid section with this selection, or duplicate it once?</p><div class="actions"><button type="button" class="primary" data-photo-duplicate-choice="fill">Fill all sections</button><button type="button" class="secondary" data-photo-duplicate-choice="once">Duplicate once</button><button type="button" class="secondary" data-photo-duplicate-choice="cancel">Cancel</button></div></div></div>`;
}

function renderPhotoPrintSnapHint() {
  const hint = state.photoPrint?.snapHint;
  if (!hint) return '';
  return `${hint.x !== null ? `<div class="photo-snap-line vertical" style="left:${hint.x}px"></div>` : ''}${hint.y !== null ? `<div class="photo-snap-line horizontal" style="top:${hint.y}px"></div>` : ''}${hint.x !== null && hint.y !== null ? `<div class="photo-snap-dot" style="left:${hint.x}px;top:${hint.y}px"></div>` : ''}`;
}
function renderPhotoPrintTool() {
  state.currentView = "photoPrint";
  const selected = getSelectedPhotoPrintItem();
  const selectedText = getSelectedPhotoPrintText();
  const photos = [...(state.photoPrint.photos || [])].sort((a,b)=>(a.z||0)-(b.z||0));
  const texts = [...(state.photoPrint.texts || [])].sort((a,b)=>(a.z||0)-(b.z||0));
  const selectedIds = getPhotoPrintSelectedIds();
  $app.innerHTML = pageShell(`
    <section class="tool-page photo-print-page">
      <div class="tool-header">
        <button class="secondary" type="button" data-action="home">← Home</button>
        <div><h2>Photo Print and Edit</h2><p class="helper">Local-only photo workspace for 8.5×11 copy paper.</p></div>
      </div>
      <div class="photo-guide-controls card">
        <div class="photo-guide-group"><strong>Paper</strong><button type="button" class="${state.photoPrint.orientation !== "landscape" ? "primary" : "secondary"}" data-photo-orientation="portrait">Portrait</button><button type="button" class="${state.photoPrint.orientation === "landscape" ? "primary" : "secondary"}" data-photo-orientation="landscape">Landscape</button></div>
        <div class="photo-guide-group"><strong>Rows</strong><button type="button" data-photo-guide-step="rows:-1">−</button><span>${Math.max(1, Math.min(8, Number(state.photoPrint.guideRows || 1)))}</span><button type="button" data-photo-guide-step="rows:1">+</button></div>
        <div class="photo-guide-group"><strong>Columns</strong><button type="button" data-photo-guide-step="cols:-1">−</button><span>${Math.max(1, Math.min(8, Number(state.photoPrint.guideCols || 1)))}</span><button type="button" data-photo-guide-step="cols:1">+</button></div>
        <button type="button" class="${state.photoPrint.snapGuides === false ? "secondary" : "primary"}" data-photo-snap-toggle>${state.photoPrint.snapGuides === false ? "Snapping Off" : "Snapping On"}</button>
        <input type="file" accept="image/*" multiple data-photo-print-upload hidden />
        <button type="button" class="primary" data-photo-print-open-upload>Upload Images</button>
        <button type="button" class="secondary" data-photo-add-text>Add Text</button>
        <button type="button" class="secondary" data-photo-duplicate-selected>Duplicate Selected</button>
        <button type="button" data-photo-print-print>Print / Save PDF</button>
      </div>
      <div class="photo-print-layout">
        <aside class="card photo-print-leftbar">
          <div class="photo-print-actions">
            <button type="button" class="secondary" data-photo-zoom-reset>Reset View</button>
            <button type="button" class="secondary" data-photo-print-clear>Clear Page</button>
          </div>
          <div class="photo-editor-panel ${(selected || selectedText) ? "" : "muted"}">
            <h3>${selectedText ? "Selected Text" : "Selected Image"}</h3>
            ${selected ? `
              <div class="photo-selected-preview"><img src="${selected.src}" alt="${escapeHtml(getPhotoPrintDisplayName(selected, (state.photoPrint.photos || []).findIndex(x => x.id === selected.id)))}" /><span>${escapeHtml(getPhotoPrintDisplayName(selected, (state.photoPrint.photos || []).findIndex(x => x.id === selected.id)))}</span></div>
              <p class="helper">Drag corners to resize evenly. Hold Shift to stretch. Use the bottom-right rotate handle to rotate.</p>
              ${selected.originalSrc ? renderPhotoFilterEditor(selected) : `<p class="helper">Right-click this image in the image list to add a filter.</p>`}
            ` : selectedText ? `<p class="helper">Use the floating text bar above the page to change font, size, color, style, alignment, opacity, spacing, layer, duplicate, or delete.</p>` : `<p class="helper">Tap a photo, text box, or image list item to edit it.</p>`}
          </div>
        </aside>
        <main class="photo-print-stage-wrap" data-photo-print-stage>
          ${selectedText ? renderPhotoTextRibbon(selectedText) : ""}
          <div class="photo-print-zoom-surface" style="width:${Math.round(getPhotoPrintPaperW() * Number(state.photoPrint.zoom || 0.75))}px;height:${Math.round(getPhotoPrintPaperH() * Number(state.photoPrint.zoom || 0.75))}px;">
            <div class="photo-print-paper" id="photoPrintPaper" aria-label="8.5 by 11 inch print area" style="width:${getPhotoPrintPaperW()}px;height:${getPhotoPrintPaperH()}px;transform:scale(${Number(state.photoPrint.zoom || 0.75)});">
              ${renderPhotoPrintGuides()}
              ${renderPhotoPrintSnapHint()}
              ${photos.map(p => `<div class="photo-item ${((state.photoPrint.selectedIds || []).includes(p.id) || p.id === state.photoPrint.selectedId) ? "selected" : ""} ${p.id === state.photoPrint.selectedId && state.photoPrint.cropMode ? "crop-mode" : ""}" data-photo-id="${p.id}" style="left:${Number.isFinite(Number(p.x)) ? Number(p.x) : 40}px;top:${Number.isFinite(Number(p.y)) ? Number(p.y) : 40}px;width:${Number.isFinite(Number(p.w)) ? Number(p.w) : 220}px;height:${Number.isFinite(Number(p.h)) ? Number(p.h) : 160}px;transform:rotate(${Number(p.rotate || 0)}deg);z-index:${p.z || 1};">
                <div class="photo-image-clip"><img src="${p.src}" alt="${escapeHtml(getPhotoPrintDisplayName(p, photos.findIndex(x => x.id === p.id)))}" style="${getPhotoPrintImgStyle(p, p.id === state.photoPrint.selectedId && state.photoPrint.cropMode)}" draggable="false" /></div>
                ${p.id === state.photoPrint.selectedId ? `${renderPhotoPrintFloatToolbar(p)}
                ${state.photoPrint.cropMode ? renderPhotoPrintCropBox(p) : `<span class="photo-resize-handle photo-resize-nw" data-photo-resize="nw"></span>
                <span class="photo-resize-handle photo-resize-ne" data-photo-resize="ne"></span>
                <span class="photo-resize-handle photo-resize-sw" data-photo-resize="sw"></span>
                <span class="photo-resize-handle photo-resize-se" data-photo-resize="se"></span>
                <span class="photo-rotate-handle photo-rotate-se" data-photo-rotate="se">↻</span>`}
                ${renderPhotoPrintResetButtons(p)}` : ""}
              </div>`).join("")}
              ${texts.map(t => `<div class="photo-text-item ${((state.photoPrint.selectedIds || []).includes(t.id) || t.id === state.photoPrint.selectedId) ? "selected" : ""} ${t.isEditing ? "editing" : ""}" data-photo-text-id="${t.id}" title="Drag to move. Double-click to edit text." style="left:${Number.isFinite(Number(t.x)) ? Number(t.x) : 90}px;top:${Number.isFinite(Number(t.y)) ? Number(t.y) : 90}px;width:${Number.isFinite(Number(t.w)) ? Number(t.w) : 320}px;height:${Number.isFinite(Number(t.h)) ? Number(t.h) : 90}px;transform:rotate(${Number(t.rotate || 0)}deg);z-index:${t.z || 1};">
                <div class="photo-text-content" contenteditable="${t.isEditing ? "true" : "false"}" spellcheck="false" data-photo-text-content="${t.id}" style="${renderPhotoTextStyle(t)}">${escapeHtml(t.text || "Text")}</div>
                ${t.id === state.photoPrint.selectedId ? `${renderPhotoTextToolbar(t)}<span class="photo-resize-handle photo-resize-nw" data-photo-text-resize="nw"></span><span class="photo-resize-handle photo-resize-ne" data-photo-text-resize="ne"></span><span class="photo-resize-handle photo-resize-sw" data-photo-text-resize="sw"></span><span class="photo-resize-handle photo-resize-se" data-photo-text-resize="se"></span>` : ""}
              </div>`).join("")}
              <div class="photo-selection-box" data-photo-selection-box hidden></div>
              ${(photos.length || texts.length) ? "" : `<div class="photo-paper-empty">Upload photos or add text, then drag them anywhere on the page.</div>`}
            </div>
          </div>
        </main>
        <aside class="card photo-print-sidebar">
          <h3>Image List</h3>
          <div class="photo-layer-list">${renderPhotoPrintLayerList()}</div>
        </aside>
      </div>
    </section>
    ${renderPhotoContextMenu()}
    ${renderPhotoPrintDuplicatePrompt()}
    ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
  `);
}

function updatePhotoPrintSelected(updater, shouldRender = true) {
  const item = getSelectedPhotoPrintItem();
  if (!item) return;
  updater(item);
  savePhotoPrintWorkspaceLocal();
  if (shouldRender) renderPhotoPrintTool();
}

async function addPhotoPrintFiles(files) {
  const list = Array.from(files || []).filter(f => f.type?.startsWith("image/"));
  if (!list.length) return;
  const added = [];
  for (const file of list) {
    const src = await readFileAsDataUrl(file);
    let dims = { width: 240, height: 180 };
    try { dims = await getImageDimensionsFromDataUrl(src); } catch (err) { console.warn("Photo Print image dimensions unavailable", err); }
    const nativeW = Math.max(40, Math.round(Number(dims.width || 240)));
    const nativeH = Math.max(40, Math.round(Number(dims.height || 180)));
    const fit = Math.min(PHOTO_PRINT_DEFAULT_UPLOAD_W / nativeW, PHOTO_PRINT_DEFAULT_UPLOAD_H / nativeH, 1);
    const displayW = Math.max(60, Math.round(nativeW * fit));
    const displayH = Math.max(60, Math.round(nativeH * fit));
    const z = ++state.photoPrint.nextZ;
    added.push({ id: crypto.randomUUID(), name: `Image ${state.photoPrint.photos.length + added.length + 1}`, originalName: file.name, src, x: 50 + ((state.photoPrint.photos.length + added.length) % 6) * 24, y: 50 + ((state.photoPrint.photos.length + added.length) % 6) * 24, w: displayW, h: displayH, nativeW, nativeH, rotate: 0, z, cropZoom: 1, cropX: 50, cropY: 50, cropL: 0, cropT: 0, cropR: 0, cropB: 0 });
  }
  state.photoPrint.photos.push(...added);
  setPhotoPrintSelection([added.at(-1)?.id || ""], added.at(-1)?.id || "");
  await savePhotoPrintWorkspaceLocal();
  renderPhotoPrintTool();
}

function applyPhotoControl(control, value) {
  updatePhotoPrintSelected(item => {
    const n = Number(value);
    if (control === "size") { const ratio = (item.h || 160) / Math.max(1, item.w || 220); item.w = n; item.h = Math.max(40, Math.round(n * ratio)); }
    if (control === "rotate") item.rotate = n;
  }, true);
}

function printPhotoPrintPage() {
  const paper = document.getElementById("photoPrintPaper");
  if (!paper) return;
  const win = window.open("", "_blank");
  if (!win) { alert("Popup blocked. Allow popups to print or save as PDF."); return; }
  const clone = paper.cloneNode(true);
  clone.style.transform = "";
  clone.style.transformOrigin = "";
  clone.querySelectorAll(".photo-item[data-photo-id]").forEach(el => {
    const photo = (state.photoPrint.photos || []).find(p => p.id === el.dataset.photoId);
    const img = el.querySelector("img");
    if (photo && img) img.style.cssText = getPhotoPrintImgStyle(photo, false);
    el.classList.remove("selected", "crop-mode");
  });
  win.document.write(`<!doctype html><html><head><title>Photo Print</title><style>
    @page{size:${state.photoPrint.orientation === "landscape" ? "11in 8.5in" : "8.5in 11in"};margin:0;} html,body{margin:0;padding:0;background:white;} .photo-print-paper{width:${state.photoPrint.orientation === "landscape" ? "11in" : "8.5in"}!important;height:${state.photoPrint.orientation === "landscape" ? "8.5in" : "11in"}!important;position:relative;overflow:hidden;background:white;box-shadow:none!important;transform:none!important;} .photo-item{position:absolute;overflow:visible;box-sizing:border-box;} .photo-image-clip{position:absolute;inset:0;overflow:hidden;} .photo-image-clip img{position:absolute;object-fit:fill;max-width:none;user-select:none;} .photo-float-toolbar,.photo-reset-float,.photo-resize-handle,.photo-crop-handle,.photo-crop-keep-box,.photo-paper-empty{display:none!important;} .photo-text-item{position:absolute;box-sizing:border-box;overflow:visible;} .photo-text-content{width:100%;height:100%;white-space:pre-wrap;display:flex;align-items:center;justify-content:center;padding:6px;box-sizing:border-box;}
  </style></head><body>${clone.outerHTML}<script>window.onload=()=>{setTimeout(()=>{window.print();},150)}<\/script></body></html>`);
  win.document.close();
}

function setPhotoPrintZoom(nextZoom, anchorEvent = null) {
  const stage = document.querySelector("[data-photo-print-stage]");
  const oldZoom = Number(state.photoPrint.zoom || 0.75);
  const zoom = Math.max(0.25, Math.min(2.5, Number(nextZoom || oldZoom)));
  if (!Number.isFinite(zoom) || Math.abs(zoom - oldZoom) < 0.001) return;
  let anchorX = 0.5;
  let anchorY = 0.5;
  if (stage && anchorEvent) {
    const rect = stage.getBoundingClientRect();
    anchorX = (anchorEvent.clientX - rect.left + stage.scrollLeft) / Math.max(1, getPhotoPrintPaperW() * oldZoom);
    anchorY = (anchorEvent.clientY - rect.top + stage.scrollTop) / Math.max(1, getPhotoPrintPaperH() * oldZoom);
  }
  state.photoPrint.zoom = zoom;
  const surface = document.querySelector(".photo-print-zoom-surface");
  const paper = document.getElementById("photoPrintPaper");
  if (surface && paper) {
    surface.style.width = `${Math.round(getPhotoPrintPaperW() * zoom)}px`;
    surface.style.height = `${Math.round(getPhotoPrintPaperH() * zoom)}px`;
    paper.style.transform = `scale(${zoom})`;
    const zoomBtn = document.querySelector("[data-photo-zoom-reset]");
    if (zoomBtn) zoomBtn.textContent = `${Math.round(zoom * 100)}%`;
    if (stage) {
      stage.scrollLeft = Math.max(0, (getPhotoPrintPaperW() * zoom * anchorX) - (anchorEvent ? (anchorEvent.clientX - stage.getBoundingClientRect().left) : (stage.clientWidth / 2)));
      stage.scrollTop = Math.max(0, (getPhotoPrintPaperH() * zoom * anchorY) - (anchorEvent ? (anchorEvent.clientY - stage.getBoundingClientRect().top) : (stage.clientHeight / 2)));
    }
    savePhotoPrintWorkspaceLocal();
  } else {
    savePhotoPrintWorkspaceLocal();
    renderPhotoPrintTool();
  }
}

let photoPrintDrag = null;
let photoTextRibbonDrag = null;
function clampPhotoTextRibbonPosition(x, y) {
  const w = 760, h = 110;
  return { x: Math.max(8, Math.min(window.innerWidth - w - 8, Number(x || 0))), y: Math.max(8, Math.min(window.innerHeight - h - 8, Number(y || 0))) };
}
document.addEventListener("pointerdown", (e) => {
  const ribbonHandle = e.target.closest?.("[data-photo-text-ribbon-drag]");
  if (state.currentView === "photoPrint" && ribbonHandle) {
    const ribbon = ribbonHandle.closest("[data-photo-text-ribbon]");
    const rect = ribbon?.getBoundingClientRect();
    const pos = state.photoPrint.textRibbonPos || { x: rect?.left || 330, y: rect?.top || 92 };
    photoTextRibbonDrag = { startX: e.clientX, startY: e.clientY, x: Number(pos.x || rect?.left || 330), y: Number(pos.y || rect?.top || 92) };
    ribbonHandle.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    return;
  }
  if (state.currentView !== "photoPrint") return;
  // Let native dblclick enter edit mode instead of starting a second drag/render cycle.
  if (e.detail >= 2 && e.target.closest?.(".photo-text-item[data-photo-text-id]")) return;
  if (e.target.closest?.("[data-photo-text-ribbon]") || e.target.closest?.("[data-photo-context-menu]") || e.target.closest?.(".photo-float-toolbar") || e.target.closest?.(".photo-reset-float")) return;
  const textContentEl = e.target.closest?.("[data-photo-text-content]");
  const textEl = e.target.closest?.(".photo-text-item[data-photo-text-id]");
  const itemEl = e.target.closest?.(".photo-item[data-photo-id]");
  if (!itemEl && !textEl) {
    const paper = e.target.closest?.("#photoPrintPaper");
    if (paper) {
      const rect = paper.getBoundingClientRect();
      const zoom = Number(state.photoPrint.zoom || 1);
      state.photoPrint.cropMode = false;
      photoPrintDrag = { hadSelection: getPhotoPrintSelectedIds().length > 0, kind: "selectBox", startX: e.clientX, startY: e.clientY, zoom, paperLeft: rect.left, paperTop: rect.top, x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
      paper.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.target.closest?.("[data-photo-print-stage]")) {
      setPhotoPrintSelection([]);
      state.photoPrint.cropMode = false;
      renderPhotoPrintTool();
    }
    return;
  }
  if (textEl) {
    const id = textEl.dataset.photoTextId;
    const item = (state.photoPrint.texts || []).find(t => t.id === id);
    if (!item) return;
    if (e.ctrlKey || e.metaKey) {
      const ids = new Set(getPhotoPrintSelectedIds());
      ids.has(id) ? ids.delete(id) : ids.add(id);
      setPhotoPrintSelection([...ids], id);
    } else if (!getPhotoPrintSelectedIds().includes(id)) {
      setPhotoPrintSelection([id], id);
    } else {
      setPhotoPrintSelection(getPhotoPrintSelectedIds(), id);
    }
    if (e.target.closest("button") || e.target.closest("textarea,input,select")) return;
    if (item.isEditing && textContentEl) { textEl.classList.add("selected", "editing"); return; }
    const rect = textEl.getBoundingClientRect();
    const resizeDir = e.target.closest("[data-photo-text-resize]")?.dataset.photoTextResize || "";
    const groupItems = !resizeDir ? getPhotoPrintSelectionItems().map(({kind,item}) => ({ kind, id:item.id, x:Number(item.x||0), y:Number(item.y||0), w:Number(item.w||1), h:Number(item.h||1) })) : [];
    pushPhotoPrintHistory();
    photoPrintDrag = { id, kind: "text", resizeDir, groupItems, startX: e.clientX, startY: e.clientY, zoom: Number(state.photoPrint.zoom || 1), x: item.x || 0, y: item.y || 0, w: item.w || (rect.width / Number(state.photoPrint.zoom || 1)), h: item.h || (rect.height / Number(state.photoPrint.zoom || 1)) };
    textEl.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    return;
  }
  const id = itemEl.dataset.photoId;
  const item = (state.photoPrint.photos || []).find(p => p.id === id);
  if (!item) return;
  if (e.ctrlKey || e.metaKey) {
    const ids = new Set(getPhotoPrintSelectedIds());
    ids.has(id) ? ids.delete(id) : ids.add(id);
    setPhotoPrintSelection([...ids], id);
  } else if (!getPhotoPrintSelectedIds().includes(id)) {
    setPhotoPrintSelection([id], id);
  } else {
    setPhotoPrintSelection(getPhotoPrintSelectedIds(), id);
  }
  const rect = itemEl.getBoundingClientRect();
  const paperRect = document.getElementById("photoPrintPaper")?.getBoundingClientRect();
  if (e.target.closest("button")) return;
  const inCropMode = id === state.photoPrint.selectedId && !!state.photoPrint.cropMode;
  const resizeDir = inCropMode ? "" : (e.target.closest("[data-photo-resize]")?.dataset.photoResize || "");
  const rotateDir = inCropMode ? "" : (e.target.closest("[data-photo-rotate]")?.dataset.photoRotate || "");
  const cropDir = inCropMode ? (e.target.closest("[data-photo-crop-handle]")?.dataset.photoCropHandle || "") : "";
  const cropBoxMove = inCropMode && !cropDir && !!e.target.closest("[data-photo-crop-box]");
  if (inCropMode && !cropDir && !cropBoxMove && !e.target.closest("[data-photo-crop-toggle]")) return;
  const bounds = getPhotoPrintCropBounds(item);
  const centerX = (paperRect?.left || 0) + ((item.x || 0) + ((item.w || rect.width) / 2)) * Number(state.photoPrint.zoom || 1);
  const centerY = (paperRect?.top || 0) + ((item.y || 0) + ((item.h || rect.height) / 2)) * Number(state.photoPrint.zoom || 1);
  const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180 / Math.PI;
  const groupItems = (!resizeDir && !rotateDir && !cropDir && !cropBoxMove) ? getPhotoPrintSelectionItems().map(({kind,item}) => ({ kind, id:item.id, x:Number(item.x||0), y:Number(item.y||0), w:Number(item.w||1), h:Number(item.h||1) })) : [];
  pushPhotoPrintHistory();
  photoPrintDrag = { id, resizeDir, rotateDir, cropDir, cropBoxMove, groupItems, startX: e.clientX, startY: e.clientY, zoom: Number(state.photoPrint.zoom || 1), paperLeft: paperRect?.left || 0, paperTop: paperRect?.top || 0, centerX, centerY, startAngle, rotate: Number(item.rotate || 0), x: item.x || 0, y: item.y || 0, w: item.w || (rect.width / Number(state.photoPrint.zoom || 1)), h: item.h || (rect.height / Number(state.photoPrint.zoom || 1)), cropL: Number(item.cropL || 0), cropT: Number(item.cropT || 0), cropR: Number(item.cropR || 0), cropB: Number(item.cropB || 0), cropVisibleW: bounds.visibleW, cropVisibleH: bounds.visibleH };
  itemEl.setPointerCapture?.(e.pointerId);
  document.querySelectorAll(".photo-item.selected").forEach(el => el.classList.remove("selected"));
  itemEl.classList.add("selected");
  e.preventDefault();
});

document.addEventListener("pointermove", (e) => {
  if (photoTextRibbonDrag && state.currentView === "photoPrint") {
    const next = clampPhotoTextRibbonPosition(photoTextRibbonDrag.x + (e.clientX - photoTextRibbonDrag.startX), photoTextRibbonDrag.y + (e.clientY - photoTextRibbonDrag.startY));
    state.photoPrint.textRibbonPos = next;
    const ribbon = document.querySelector("[data-photo-text-ribbon]");
    if (ribbon) { ribbon.style.left = `${next.x}px`; ribbon.style.top = `${next.y}px`; }
    return;
  }
  if (!photoPrintDrag || state.currentView !== "photoPrint") return;
  const dragZoom = Number(photoPrintDrag.zoom || state.photoPrint.zoom || 1);
  const dx = (e.clientX - photoPrintDrag.startX) / dragZoom;
  const dy = (e.clientY - photoPrintDrag.startY) / dragZoom;
  if (photoPrintDrag.kind === "selectBox") {
    const box = document.querySelector("[data-photo-selection-box]");
    if (box) {
      const x1 = photoPrintDrag.x, y1 = photoPrintDrag.y;
      const x2 = (e.clientX - photoPrintDrag.paperLeft) / dragZoom;
      const y2 = (e.clientY - photoPrintDrag.paperTop) / dragZoom;
      box.hidden = false;
      box.style.left = `${Math.min(x1,x2)}px`;
      box.style.top = `${Math.min(y1,y2)}px`;
      box.style.width = `${Math.abs(x2-x1)}px`;
      box.style.height = `${Math.abs(y2-y1)}px`;
    }
    return;
  }
  const item = photoPrintDrag.kind === "text" ? (state.photoPrint.texts || []).find(t => t.id === photoPrintDrag.id) : (state.photoPrint.photos || []).find(p => p.id === photoPrintDrag.id);
  if (!item) return;
  if (photoPrintDrag.kind === "text") {
    if (photoPrintDrag.resizeDir) {
      let newX = photoPrintDrag.x, newY = photoPrintDrag.y, newW = photoPrintDrag.w, newH = photoPrintDrag.h;
      if (photoPrintDrag.resizeDir.includes("e")) newW = photoPrintDrag.w + dx;
      if (photoPrintDrag.resizeDir.includes("s")) newH = photoPrintDrag.h + dy;
      if (photoPrintDrag.resizeDir.includes("w")) { newW = photoPrintDrag.w - dx; newX = photoPrintDrag.x + dx; }
      if (photoPrintDrag.resizeDir.includes("n")) { newH = photoPrintDrag.h - dy; newY = photoPrintDrag.y + dy; }
      item.w = Math.max(40, newW); item.h = Math.max(24, newH); item.x = newX; item.y = newY;
    } else if (Array.isArray(photoPrintDrag.groupItems) && photoPrintDrag.groupItems.length > 1) {
      const activeStart = photoPrintDrag.groupItems.find(g => g.id === item.id) || { x: photoPrintDrag.x, y: photoPrintDrag.y };
      const snapped = snapPhotoPrintPosition(item, activeStart.x + dx, activeStart.y + dy);
      const offX = snapped.x - activeStart.x;
      const offY = snapped.y - activeStart.y;
      photoPrintDrag.groupItems.forEach(g => {
        const found = g.kind === "text" ? (state.photoPrint.texts || []).find(t => t.id === g.id) : (state.photoPrint.photos || []).find(p => p.id === g.id);
        if (!found) return;
        found.x = g.x + offX; found.y = g.y + offY;
        const el = g.kind === "text" ? document.querySelector(`.photo-text-item[data-photo-text-id="${CSS.escape(g.id)}"]`) : document.querySelector(`.photo-item[data-photo-id="${CSS.escape(g.id)}"]`);
        if (el) { el.style.left = `${found.x}px`; el.style.top = `${found.y}px`; el.classList.add("selected"); }
      });
    } else {
      const snapped = snapPhotoPrintPosition(item, photoPrintDrag.x + dx, photoPrintDrag.y + dy);
      item.x = snapped.x; item.y = snapped.y;
    }
    const textEl = document.querySelector(`.photo-text-item[data-photo-text-id="${CSS.escape(item.id)}"]`);
    if (textEl) { textEl.style.left = `${item.x}px`; textEl.style.top = `${item.y}px`; textEl.style.width = `${item.w}px`; textEl.style.height = `${item.h}px`; textEl.classList.add("selected"); updatePhotoPrintSnapHintDom(); }
    return;
  }
  if (photoPrintDrag.rotateDir) {
    const ang = Math.atan2(e.clientY - photoPrintDrag.centerY, e.clientX - photoPrintDrag.centerX) * 180 / Math.PI;
    item.rotate = Math.round(photoPrintDrag.rotate + (ang - photoPrintDrag.startAngle));
  } else if (photoPrintDrag.cropDir) {
    const cx = dx / Math.max(1, photoPrintDrag.w) * 100;
    const cy = dy / Math.max(1, photoPrintDrag.h) * 100;
    if (photoPrintDrag.cropDir.includes("w")) item.cropL = Math.max(0, Math.min(95 - Number(item.cropR || 0), photoPrintDrag.cropL + cx));
    if (photoPrintDrag.cropDir.includes("e")) item.cropR = Math.max(0, Math.min(95 - Number(item.cropL || 0), photoPrintDrag.cropR - cx));
    if (photoPrintDrag.cropDir.includes("n")) item.cropT = Math.max(0, Math.min(95 - Number(item.cropB || 0), photoPrintDrag.cropT + cy));
    if (photoPrintDrag.cropDir.includes("s")) item.cropB = Math.max(0, Math.min(95 - Number(item.cropT || 0), photoPrintDrag.cropB - cy));
  } else if (photoPrintDrag.cropBoxMove) {
    const cx = dx / Math.max(1, photoPrintDrag.w) * 100;
    const cy = dy / Math.max(1, photoPrintDrag.h) * 100;
    const newL = Math.max(0, Math.min(100 - photoPrintDrag.cropVisibleW, photoPrintDrag.cropL + cx));
    const newT = Math.max(0, Math.min(100 - photoPrintDrag.cropVisibleH, photoPrintDrag.cropT + cy));
    item.cropL = newL;
    item.cropT = newT;
    item.cropR = Math.max(0, 100 - newL - photoPrintDrag.cropVisibleW);
    item.cropB = Math.max(0, 100 - newT - photoPrintDrag.cropVisibleH);
  } else if (photoPrintDrag.resizeDir) {
    let newX = photoPrintDrag.x;
    let newY = photoPrintDrag.y;
    let newW = photoPrintDrag.w;
    let newH = photoPrintDrag.h;
    if (photoPrintDrag.resizeDir.includes("e")) newW = photoPrintDrag.w + dx;
    if (photoPrintDrag.resizeDir.includes("s")) newH = photoPrintDrag.h + dy;
    if (photoPrintDrag.resizeDir.includes("w")) { newW = photoPrintDrag.w - dx; newX = photoPrintDrag.x + dx; }
    if (photoPrintDrag.resizeDir.includes("n")) { newH = photoPrintDrag.h - dy; newY = photoPrintDrag.y + dy; }
    if (!e.shiftKey) {
      const ratio = Math.max(0.05, photoPrintDrag.h / Math.max(1, photoPrintDrag.w));
      const scale = Math.max(40 / photoPrintDrag.w, 40 / photoPrintDrag.h, Math.max(newW / photoPrintDrag.w, newH / photoPrintDrag.h));
      newW = photoPrintDrag.w * scale;
      newH = photoPrintDrag.h * scale;
      if (photoPrintDrag.resizeDir.includes("w")) newX = photoPrintDrag.x + (photoPrintDrag.w - newW);
      if (photoPrintDrag.resizeDir.includes("n")) newY = photoPrintDrag.y + (photoPrintDrag.h - newH);
    }
    item.w = Math.max(40, newW);
    item.h = Math.max(40, newH);
    item.x = Math.max(-item.w + 20, Math.min(getPhotoPrintPaperW() - 20, newX));
    item.y = Math.max(-item.h + 20, Math.min(getPhotoPrintPaperH() - 20, newY));
  } else if (Array.isArray(photoPrintDrag.groupItems) && photoPrintDrag.groupItems.length > 1) {
    const activeStart = photoPrintDrag.groupItems.find(g => g.id === item.id) || { x: photoPrintDrag.x, y: photoPrintDrag.y };
    let nextX = Math.max(-item.w + 20, Math.min(getPhotoPrintPaperW() - 20, activeStart.x + dx));
    let nextY = Math.max(-item.h + 20, Math.min(getPhotoPrintPaperH() - 20, activeStart.y + dy));
    const snapped = snapPhotoPrintPosition(item, nextX, nextY);
    const offX = snapped.x - activeStart.x;
    const offY = snapped.y - activeStart.y;
    photoPrintDrag.groupItems.forEach(g => {
      const found = g.kind === "text" ? (state.photoPrint.texts || []).find(t => t.id === g.id) : (state.photoPrint.photos || []).find(p => p.id === g.id);
      if (!found) return;
      found.x = g.x + offX; found.y = g.y + offY;
      const el = g.kind === "text" ? document.querySelector(`.photo-text-item[data-photo-text-id="${CSS.escape(g.id)}"]`) : document.querySelector(`.photo-item[data-photo-id="${CSS.escape(g.id)}"]`);
      if (el) { el.style.left = `${found.x}px`; el.style.top = `${found.y}px`; el.classList.add("selected"); }
    });
  } else {
    let nextX = Math.max(-item.w + 20, Math.min(getPhotoPrintPaperW() - 20, photoPrintDrag.x + dx));
    let nextY = Math.max(-item.h + 20, Math.min(getPhotoPrintPaperH() - 20, photoPrintDrag.y + dy));
    const snapped = snapPhotoPrintPosition(item, nextX, nextY);
    item.x = Math.max(-item.w + 20, Math.min(getPhotoPrintPaperW() - 20, snapped.x));
    item.y = Math.max(-item.h + 20, Math.min(getPhotoPrintPaperH() - 20, snapped.y));
  }
  const el = document.querySelector(`.photo-item[data-photo-id="${CSS.escape(item.id)}"]`);
  if (el) {
    el.style.left = `${item.x}px`; el.style.top = `${item.y}px`; el.style.width = `${item.w}px`; el.style.height = `${item.h}px`; el.style.transform = `rotate(${item.rotate || 0}deg)`; el.classList.add("selected");
    const img = el.querySelector("img");
    if (img) img.style.cssText = getPhotoPrintImgStyle(item, item.id === state.photoPrint.selectedId && state.photoPrint.cropMode);
    updatePhotoPrintSnapHintDom();
    const cropBox = el.querySelector("[data-photo-crop-box]");
    if (cropBox) { const b = getPhotoPrintCropBounds(item); cropBox.style.left = `${b.l}%`; cropBox.style.top = `${b.t}%`; cropBox.style.width = `${b.visibleW}%`; cropBox.style.height = `${b.visibleH}%`; }
  }
});

function updatePhotoPrintSnapHintDom() {
  const paper = document.getElementById('photoPrintPaper');
  if (!paper) return;
  paper.querySelectorAll('.photo-snap-line,.photo-snap-dot').forEach(el => el.remove());
  const html = renderPhotoPrintSnapHint();
  if (html) paper.insertAdjacentHTML('beforeend', html);
}
async function finishPhotoPrintPointerDrag() {
  if (photoTextRibbonDrag) {
    photoTextRibbonDrag = null;
    await savePhotoPrintWorkspaceLocal();
    return;
  }
  if (!photoPrintDrag) return;
  if (photoPrintDrag.kind === "selectBox") {
    const box = document.querySelector("[data-photo-selection-box]");
    const rect = box?.getBoundingClientRect();
    const paperRect = document.getElementById("photoPrintPaper")?.getBoundingClientRect();
    const zoom = Number(photoPrintDrag.zoom || state.photoPrint.zoom || 1);
    if (rect && paperRect && rect.width > 4 && rect.height > 4) {
      const sel = { x:(rect.left-paperRect.left)/zoom, y:(rect.top-paperRect.top)/zoom, w:rect.width/zoom, h:rect.height/zoom };
      const hits = [...(state.photoPrint.photos||[]), ...(state.photoPrint.texts||[])].filter(item => {
        const b = { x:Number(item.x||0), y:Number(item.y||0), w:Number(item.w||1), h:Number(item.h||1) };
        return b.x < sel.x + sel.w && b.x + b.w > sel.x && b.y < sel.y + sel.h && b.y + b.h > sel.y;
      }).map(item => item.id);
      setPhotoPrintSelection(hits);
    } else {
      setPhotoPrintSelection([]);
    }
    photoPrintDrag = null;
    renderPhotoPrintTool();
    return;
  }
  state.photoPrint.snapHint = null;
  photoPrintDrag = null;
  await savePhotoPrintWorkspaceLocal();
  renderPhotoPrintTool();
}

document.addEventListener("pointerup", finishPhotoPrintPointerDrag);
document.addEventListener("pointercancel", finishPhotoPrintPointerDrag);
document.addEventListener("lostpointercapture", async () => {
  if (photoTextRibbonDrag) {
    photoTextRibbonDrag = null;
    await savePhotoPrintWorkspaceLocal();
  }
});




document.addEventListener("dblclick", async (e) => {
  if (state.currentView !== "photoPrint") return;
  const textEl = e.target.closest?.(".photo-text-item[data-photo-text-id]");
  if (!textEl) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  const id = textEl.dataset.photoTextId;
  const item = (state.photoPrint.texts || []).find(t => t.id === id);
  if (!item) return;

  // v180: enter edit mode immediately on the double-click and focus the actual
  // contenteditable node in-place. Re-rendering here caused Chrome to show the
  // text cursor mode but not place the caret until a third click.
  (state.photoPrint.texts || []).forEach(t => { t.isEditing = t.id === id; });
  state.photoPrint.selectedId = id;
  state.photoPrint.selectedType = "text";
  state.photoPrint.suppressTextBlurUntil = Date.now() + 900;

  document.querySelectorAll(".photo-text-item").forEach(el => {
    const active = el.dataset.photoTextId === id;
    el.classList.toggle("selected", active);
    el.classList.toggle("editing", active);
    const c = el.querySelector("[data-photo-text-content]");
    if (c) c.setAttribute("contenteditable", active ? "true" : "false");
  });

  const focusEditableText = () => {
    const content = document.querySelector(`.photo-text-item[data-photo-text-id="${CSS.escape(id)}"] [data-photo-text-content]`);
    if (!content) return false;
    content.setAttribute("contenteditable", "true");
    content.tabIndex = 0;
    content.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(content);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    return document.activeElement === content;
  };

  focusEditableText();
  requestAnimationFrame(() => {
    focusEditableText();
    setTimeout(focusEditableText, 25);
    setTimeout(focusEditableText, 75);
  });
});

document.addEventListener("focusout", async (e) => {
  if (state.currentView !== "photoPrint") return;
  const content = e.target.closest?.("[data-photo-text-content]");
  if (!content) return;
  if (Date.now() < Number(state.photoPrint.suppressTextBlurUntil || 0)) return;
  const related = e.relatedTarget;
  if (related?.closest?.("[data-photo-text-ribbon]")) return;
  const id = content.dataset.photoTextContent;
  const item = (state.photoPrint.texts || []).find(t => t.id === id);
  if (!item) return;
  item.text = content.innerText || "";
  item.isEditing = false;
  await savePhotoPrintWorkspaceLocal();
  renderPhotoPrintTool();
});

document.addEventListener("wheel", (e) => {
  if (state.currentView !== "photoPrint") return;
  const stage = e.target.closest?.("[data-photo-print-stage]");
  if (!stage) return;
  e.preventDefault();
  const current = Number(state.photoPrint.zoom || 0.75);
  const factor = e.deltaY < 0 ? 1.08 : 0.92;
  setPhotoPrintZoom(current * factor, e);
}, { passive: false });


document.addEventListener("dragstart", (e) => {
  if (state.currentView !== "photoPrint") return;
  const row = e.target.closest?.("[data-photo-layer-drag]");
  if (!row) return;
  state.photoPrint.layerDragId = row.dataset.photoLayerDrag || "";
  e.dataTransfer.effectAllowed = "move";
  try { e.dataTransfer.setData("text/plain", state.photoPrint.layerDragId); } catch (err) {}
});

document.addEventListener("dragover", (e) => {
  if (state.currentView !== "photoPrint") return;
  const row = e.target.closest?.("[data-photo-layer-drag]");
  if (!row || !state.photoPrint.layerDragId) return;
  e.preventDefault();
  row.classList.add("drag-over");
});

document.addEventListener("dragleave", (e) => {
  e.target.closest?.("[data-photo-layer-drag]")?.classList.remove("drag-over");
});

document.addEventListener("drop", async (e) => {
  if (state.currentView !== "photoPrint") return;
  const row = e.target.closest?.("[data-photo-layer-drag]");
  const dragId = state.photoPrint.layerDragId;
  if (!row || !dragId) return;
  e.preventDefault();
  document.querySelectorAll(".photo-layer-row.drag-over").forEach(el => el.classList.remove("drag-over"));
  const rows = Array.from(document.querySelectorAll("[data-photo-layer-drag]"));
  const targetIndex = Math.max(0, rows.indexOf(row));
  movePhotoPrintLayerTo(dragId, targetIndex);
  state.photoPrint.selectedId = dragId;
  state.photoPrint.layerDragId = "";
  await savePhotoPrintWorkspaceLocal();
  renderPhotoPrintTool();
});

document.addEventListener("dragend", () => {
  if (state.photoPrint) state.photoPrint.layerDragId = "";
  document.querySelectorAll(".photo-layer-row.drag-over").forEach(el => el.classList.remove("drag-over"));
});

document.addEventListener("contextmenu", async (e) => {
  if (state.currentView !== "photoPrint") return;
  const row = e.target.closest?.("[data-photo-context-filter]");
  if (!row) return;
  e.preventDefault();
  const id = row.dataset.photoContextFilter;
  const item = (state.photoPrint.photos || []).find(p => p.id === id);
  if (!item) return;
  state.photoPrint.selectedId = id;
  state.photoPrint.selectedType = "photo";
  const pad = 170;
  state.photoPrint.contextMenu = {
    id,
    x: Math.min(window.innerWidth - pad, Math.max(8, e.clientX)),
    y: Math.min(window.innerHeight - 90, Math.max(8, e.clientY))
  };
  renderPhotoPrintTool();
});

document.addEventListener("pointerdown", (e) => {
  if (state.currentView !== "photoPrint") return;
  if (!state.photoPrint?.contextMenu) return;
  if (e.target.closest?.("[data-photo-context-menu]") || e.target.closest?.("[data-photo-context-filter]")) return;
  state.photoPrint.contextMenu = null;
  renderPhotoPrintTool();
});


// Curriculum workspace: uses the existing weeklyThemes/current document without migrating data.
function curriculumCanEdit() { return canUseLeadership(state.session); }
function curriculumSchoolIds() { return [...new Set([...(state.session?.schoolIds || []), state.session?.schoolId].filter(Boolean))]; }
function curriculumActiveSchool() {
  const ids = curriculumSchoolIds();
  if (!state.curriculumSchoolId || (!ids.includes(state.curriculumSchoolId) && !canUseSystemAdmin(state.session))) state.curriculumSchoolId = ids[0] || state.selectedSchoolId || "";
  return state.curriculumSchoolId;
}
function curriculumEsc(v) { return escapeHtml(String(v ?? "")); }
function curriculumThemeRows() {
  const cfg = getWeeklyThemeSettings();
  const weeks = Object.keys(cfg.themes || {}).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
  if (!weeks.length) return `<div class="empty">No weekly themes have been added yet.</div>`;
  return `<div class="curriculum-theme-list">${weeks.map(week => {
    const key = String(week), theme = cfg.themes[key] || "";
    const date = cfg.dateRanges?.[key] || "";
    const letterland = cfg.letterlands?.[key] || "";
    const ideas = cfg.ideasEvents?.[key] || "";
    const seedling = cfg.seedlingsValues?.[key] || "";
    return `<article class="curriculum-theme-row"><span class="curriculum-week">${curriculumEsc(cfg.labels?.[key] || `Week ${week}`)}</span><div><strong>${curriculumEsc(theme || "Theme not set")}</strong><div class="curriculum-meta">${[date,letterland && `Letterland: ${letterland}`,seedling && `Seedlings: ${seedling}`].filter(Boolean).map(curriculumEsc).join(" · ")}</div>${ideas ? `<div class="curriculum-meta">${curriculumEsc(ideas)}</div>` : ""}</div></article>`;
  }).join("")}</div>`;
}
async function loadCurriculumData(force=false) {
  if (!force && Date.now() - state.curriculumLoadedAt < 30000) return;
  const schoolIds = curriculumSchoolIds();
  const [ole,feedback,catalog] = await Promise.all([
    getDocs(collection(db,"curriculumOle")), getDocs(collection(db,"curriculumFeedback")), getDocs(collection(db,"curriculumOleCatalog"))
  ]);
  const allCatalogRecords=catalog.docs.map(d=>({id:d.id,...d.data()})).filter(x=>schoolIds.includes(x.schoolId)||canUseSystemAdmin(state.session));
  state.oleCatalog=allCatalogRecords.filter(x=>x.recordType!=='category');
  state.oleCatalogCategories=allCatalogRecords.filter(x=>x.recordType==='category');
  state.curriculumOle = ole.docs.map(d=>({id:d.id,...d.data()})).filter(x=>schoolIds.includes(x.schoolId) || canUseSystemAdmin(state.session));
  state.curriculumFeedback = feedback.docs.map(d=>({id:d.id,...d.data()})).filter(x=>schoolIds.includes(x.schoolId) || canUseSystemAdmin(state.session));
  state.curriculumLoadedAt = Date.now();
}
async function openCurriculum() {
  if (!canOpenTool(state.session, "curriculum")) { renderHome(); return; }
  state.curriculumTab = state.curriculumTab || "weeklyThemes";
  await withAppLoading("Opening Curriculum...", async()=> {
    await loadWeeklyThemes();
    if(state.curriculumTab!=="weeklyThemes") await loadCurriculumData(true);
    renderCurriculum();
  });
}
function curriculumSchoolPicker() {
  const ids = curriculumSchoolIds();
  const schools = state.schools.filter(s=>ids.includes(s.id) || canUseSystemAdmin(state.session));
  if (schools.length < 2) return `<span class="curriculum-school">${curriculumEsc(schools[0]?.name || "My school")}</span>`;
  return `<label class="curriculum-school">School <select data-curriculum-school>${schools.map(s=>`<option value="${curriculumEsc(s.id)}" ${curriculumActiveSchool()===s.id?"selected":""}>${curriculumEsc(s.name)}</option>`).join("")}</select></label>`;
}
function renderCurriculum() {
  state.currentView="curriculum";
  const canEdit=curriculumCanEdit();
  const tabs=[['weeklyThemes','Weekly Themes'],['ole','OLE Kits'],['feedback','Feedback'],['printables','Printables']];
  $app.innerHTML=pageShell(`<section class="curriculum-workspace"><div class="curriculum-heading"><div class="curriculum-title"><h1>Curriculum</h1></div>${curriculumSchoolPicker()}</div>
  <div class="nav-tabs curriculum-tabs">${tabs.map(([id,name])=>`<button type="button" data-curriculum-tab="${id}" class="${state.curriculumTab===id?'active':''}">${name}</button>`).join('')}</div>
  ${state.curriculumTab==='weeklyThemes' ? `<section class="card"><div class="section-head compact"><div><h2>Weekly themes</h2><p class="helper">Browse the year at a glance.</p></div>${canEdit?`<button type="button" class="secondary small" data-curriculum-edit-themes>${state.curriculumEditingThemes?'Close editor':'Edit themes'}</button>`:''}</div>${canEdit && state.curriculumEditingThemes?renderWeeklyThemesLeadershipTab():curriculumThemeRows()}</section>`:''}
  ${state.curriculumTab==='ole'?renderCurriculumOle():''}
  ${state.curriculumTab==='feedback'?renderCurriculumFeedback():''}
  ${state.curriculumTab==='printables'?renderCurriculumPrintables():''}
  </section>${state.toast?`<div class="toast">${state.toast}</div>`:''}`);
}
function curriculumOleForSchool() { return state.curriculumOle.filter(x=>x.schoolId===curriculumActiveSchool()); }
function oleSelected() { const items=curriculumOleForSchool();return items.find(x=>x.id===state.oleSelectedId)||null; }
function oleTrail(item) {const items=curriculumOleForSchool(),trail=[];let cur=item;const seen=new Set();while(cur&&!seen.has(cur.id)){trail.unshift(cur);seen.add(cur.id);cur=items.find(x=>x.id===cur.parentId);}return trail;}
function oleChildren(id) {return curriculumOleForSchool().filter(x=>(x.parentId||'')===(id||'')).sort((a,b)=>a.name.localeCompare(b.name));}
function oleLocationLabel(x){const names=oleTrail(x).map(y=>y.name);return names.join(' / ');}
function oleTags(x){return Array.isArray(x.tags)?x.tags:typeof x.tags==='string'?x.tags.split(',').map(y=>y.trim()).filter(Boolean):[];}
function oleItemCard(x){const children=oleChildren(x.id);const can=curriculumCanEdit();return `<div class="ole-item-card"><button type="button" class="ole-item-main" data-ole-open="${curriculumEsc(x.id)}"><span class="ole-item-icon">${{location:'🌳',shed:'🏠',bin:'📦',toy:'🧸',material:'✂️'}[x.kind]||'•'}</span><span class="ole-item-copy"><strong>${curriculumEsc(x.name)}</strong><small>${curriculumEsc(x.kind)}${children.length?' · '+children.length+' inside':''}${x.kind==='material'||x.kind==='toy'?' · Qty '+(Number(x.quantity)||0):''}</small>${oleTags(x).length?`<small>${oleTags(x).map(curriculumEsc).join(' · ')}</small>`:''}</span><span>›</span></button>${can?`<button type="button" class="secondary small" data-curriculum-edit-ole="${curriculumEsc(x.id)}">Edit</button>`:''}</div>`;}
function curriculumOleTree(){const selected=oleSelected(),items=curriculumOleForSchool(),q=String(state.oleSearch||'').trim().toLowerCase();if(q){const results=items.filter(x=>[x.name,x.notes,oleTags(x).join(' '),oleLocationLabel(x)].join(' ').toLowerCase().includes(q));return `<div class="ole-results"><h3>${results.length} search result(s)</h3>${results.map(x=>`<div><button type="button" class="ole-result" data-ole-open="${curriculumEsc(x.id)}"><strong>${curriculumEsc(x.name)}</strong><small>${curriculumEsc(oleLocationLabel(x))}</small></button></div>`).join('')||'<div class="empty">No matching materials or storage locations.</div>'}</div>`;}
const trail=selected?oleTrail(selected):[];const kids=oleChildren(selected?.id||'');return `<div class="ole-breadcrumb"><button type="button" data-ole-root>All locations</button>${trail.map(x=>`<span>›</span><button type="button" data-ole-open="${curriculumEsc(x.id)}">${curriculumEsc(x.name)}</button>`).join('')}</div>${selected?`<div class="ole-current"><h3>${curriculumEsc(selected.name)}</h3><p class="helper">${curriculumEsc(selected.kind)}${selected.notes?' · '+curriculumEsc(selected.notes):''}</p>${['material','toy'].includes(selected.kind)?`<p>Quantity: <strong>${Number(selected.quantity)||0}</strong> · Condition: ${curriculumEsc(selected.condition||'Good')}</p><p>Kit tags: ${oleTags(selected).map(curriculumEsc).join(', ')||'None'}</p>`:''}</div>`:''}<div class="ole-grid">${kids.map(oleItemCard).join('')||'<div class="empty">Nothing stored here yet.</div>'}</div>`;}
function curriculumWizardHtml() {
  const w = state.curriculumWizard;
  if (!w) return '';
  const esc = curriculumEsc;
  const field = (label, name, value='', hint='') => `<label>${label}<input name="${name}" value="${esc(value)}" ${hint ? `placeholder="${esc(hint)}"` : ''} maxlength="120" required></label>`;
  let body = '';
  if(w.step===0) body = `<p class="helper">Start with the outdoor location, then set up its sheds and bins.</p>${field('Location name','location',w.name,'e.g. Preschool OLE')}`;
  if(w.step===1) body = `<p class="helper">How many sheds are at ${esc(w.name)}?</p><label>Number of sheds<input type="number" name="shedCount" min="0" max="30" value="${w.sheds.length}" required></label>`;
  if(w.step===2) body = `<p class="helper">Name each shed and choose how many bins are in it. Different sheds can have different numbers of bins.</p>${w.sheds.map((shed,i)=>`<div class="curriculum-wizard-block"><h4>Shed ${i+1}</h4>${field(`Shed name`,`shedName_${i}`,shed.name,`Shed ${i+1}`)}<label>Number of bins<input type="number" name="binCount_${i}" min="0" max="100" value="${shed.bins.length}" required></label></div>`).join('') || '<p>No sheds selected. You can still add one later using the inventory editor.</p>'}`;
  if(w.step===3) body = `<p class="helper">Name the bins and list their contents. Enter one material per line, like the items in What I Like. You can edit everything later.</p>${w.sheds.map((shed,i)=>`<div class="curriculum-wizard-block"><h4>${esc(shed.name)}</h4>${shed.bins.map((bin,j)=>`<div class="curriculum-wizard-bin">${field('Bin name',`binName_${i}_${j}`,bin.name,`Bin ${j+1}`)}<label>Materials in this bin (one per line)<textarea name="materials_${i}_${j}" rows="3" placeholder="Buckets&#10;Shovels&#10;Sand molds">${esc(bin.materials.join('\n'))}</textarea></label></div>`).join('') || '<p class="helper">No bins in this shed.</p>'}</div>`).join('') || '<p class="helper">No sheds to configure.</p>'}`;
  return `<section class="card curriculum-wizard"><div class="section-head compact"><div><p class="eyebrow">LOCATION SETUP · STEP ${w.step+1} OF 4</p><h3>${['Add location','Sheds','Shed details','Bins & materials'][w.step]}</h3></div><button type="button" class="secondary small" data-curriculum-wizard-cancel>Cancel</button></div><form id="curriculumWizardForm" class="curriculum-form">${body}<div class="actions">${w.step ? '<button type="button" class="secondary" data-curriculum-wizard-back>Back</button>' : ''}<button type="submit">${w.step===3?'Save location & inventory':'Continue'}</button></div></form></section>`;
}
function curriculumWizardCapture(form) {
 const w=state.curriculumWizard, d=new FormData(form);
 if(w.step===0){const name=String(d.get('location')||'').trim();if(!name)throw Error('Enter a location name.');w.name=name;}
 if(w.step===1){const n=Number(d.get('shedCount'));if(!Number.isInteger(n)||n<0||n>30)throw Error('Choose 0 to 30 sheds.');w.sheds=Array.from({length:n},(_,i)=>w.sheds[i]||{name:`Shed ${i+1}`,bins:[]});}
 if(w.step===2){w.sheds.forEach((shed,i)=>{shed.name=String(d.get(`shedName_${i}`)||'').trim();if(!shed.name)throw Error('Name every shed.');const n=Number(d.get(`binCount_${i}`));if(!Number.isInteger(n)||n<0||n>100)throw Error('Choose 0 to 100 bins per shed.');shed.bins=Array.from({length:n},(_,j)=>shed.bins[j]||{name:`Bin ${j+1}`,materials:[]});});}
 if(w.step===3){w.sheds.forEach((shed,i)=>shed.bins.forEach((bin,j)=>{bin.name=String(d.get(`binName_${i}_${j}`)||'').trim();if(!bin.name)throw Error('Name every bin.');bin.materials=String(d.get(`materials_${i}_${j}`)||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}));}
}
async function curriculumWizardSave() {
 const w=state.curriculumWizard,schoolId=curriculumActiveSchool();if(!schoolId||!curriculumCanEdit())throw Error('School or edit permission missing.');
 const nodes=[];const locId=doc(collection(db,'curriculumOle')).id;nodes.push({id:locId,kind:'location',name:w.name,parentId:''});
 for(const shed of w.sheds){const sid=doc(collection(db,'curriculumOle')).id;nodes.push({id:sid,kind:'shed',name:shed.name,parentId:locId});for(const bin of shed.bins){const bid=doc(collection(db,'curriculumOle')).id;nodes.push({id:bid,kind:'bin',name:bin.name,parentId:sid});for(const material of bin.materials){nodes.push({id:doc(collection(db,'curriculumOle')).id,kind:'material',name:material,parentId:bid});}}}
 // Each item uses the same document schema as the existing OLE editor.
 for(const node of nodes)await setDoc(doc(db,'curriculumOle',node.id),{kind:node.kind,name:node.name,parentId:node.parentId,notes:'',schoolId,updatedBy:state.session.uid,updatedAt:serverTimestamp()});
 state.curriculumWizard=null;await loadCurriculumData(true);showToast(`Location saved with ${nodes.length-1} items.`);renderCurriculum();
}
function renderCurriculumOle(){
 const items=curriculumOleForSchool(),can=curriculumCanEdit(),esc=curriculumEsc;
 const catalog=(state.oleCatalog||[]).filter(x=>x.schoolId===curriculumActiveSchool());
 const selected=oleSelected(), edit=items.find(x=>x.id===state.curriculumOleEditId);
 const mode=can?(state.oleWorkspaceMode||'storage'):'storage';
 const manage=can&&state.oleManageMode===true;
 const kitTags=[...new Set(catalog.flatMap(x=>oleTags(x)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const search=String(state.oleSearch||'').trim().toLowerCase();
 const ancestors=selected?oleTrail(selected):[];
 const breadcrumb=`<div class="ole22-crumb"><button type="button" data-ole-root>All locations</button>${ancestors.map(x=>`<span>›</span><button type="button" data-ole-open="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>`;
 const nav=can?`<div class="ole22-tabs"><button type="button" data-ole-mode="storage" class="${mode==='storage'||mode==='edit'?'active':''}">Locations & kits</button><button type="button" data-ole-mode="catalog" class="${mode==='catalog'?'active':''}">Material catalog</button><button type="button" data-ole-mode="import" class="${mode==='import'?'active':''}">Import CSV</button></div>`:'';
 const header=`<header class="ole22-header"><h2>OLE Inventory</h2></header>${nav}`;
 if(mode==='catalog'){
  const categories=(state.oleCatalogCategories||[]).filter(x=>x.schoolId===curriculumActiveSchool()).sort((a,b)=>a.name.localeCompare(b.name));
  const tags=[...new Set(catalog.flatMap(x=>oleTags(x)).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const selectedTag=state.oleCatalogTag||'';
  const searchText=String(state.oleCatalogSearch||'').trim().toLowerCase();
  const groupFor=tag=>categories.find(c=>(c.tags||[]).some(t=>t.toLowerCase()===tag.toLowerCase()));
  const groups=[...categories.map(c=>({id:c.id,name:c.name,tags:tags.filter(t=>groupFor(t)?.id===c.id)})),{id:'uncategorized',name:'Uncategorized',tags:tags.filter(t=>!groupFor(t))}];
  const selectedCategory=groups.find(g=>g.id===state.oleCatalogCategory)||groups[0];
  const visibleGroups=groups.filter(g=>!searchText||g.name.toLowerCase().includes(searchText)||g.tags.some(t=>t.toLowerCase().includes(searchText)||catalog.some(x=>oleTags(x).some(tag=>tag.toLowerCase()===t.toLowerCase())&&x.name.toLowerCase().includes(searchText))));
  const categoryList=visibleGroups.map(g=>`<button type="button" class="ole33-category ${selectedCategory?.id===g.id?'active':''}" data-ole-catalog-category="${esc(g.id)}"><span><strong>${esc(g.name)}</strong><small>${g.tags.length} metadata groups</small></span><span aria-hidden="true">›</span></button>`).join('');
  const tagCard=t=>{const n=catalog.filter(x=>oleTags(x).some(tag=>tag.toLowerCase()===t.toLowerCase())).length;const assigned=groupFor(t);return `<div class="ole33-tag"><button type="button" class="ole33-tag-main" data-ole-catalog-tag="${esc(t)}"><strong>${esc(t)}</strong><small>${n} material${n===1?'':'s'} <span>›</span></small></button><label class="ole33-move">Move to category<select aria-label="Move ${esc(t)} to category" data-ole-catalog-move="${esc(t)}"><option value="">Uncategorized</option>${categories.map(c=>`<option value="${esc(c.id)}" ${assigned?.id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label></div>`;};
  const tagged=selectedTag?catalog.filter(x=>oleTags(x).some(t=>t.toLowerCase()===selectedTag.toLowerCase())):[];
  const selectedTags=(selectedCategory?.tags||[]).filter(t=>!searchText||t.toLowerCase().includes(searchText)||catalog.some(x=>oleTags(x).some(tag=>tag.toLowerCase()===t.toLowerCase())&&x.name.toLowerCase().includes(searchText)));
  const details=selectedTag?`<div class="ole33-detail-top"><button type="button" class="ole28-back" data-ole-catalog-close><span class="ole28-back-arrow">←</span><span><strong>Back to metadata</strong><small>${esc(selectedCategory?.name||'Categories')}</small></span></button><div class="ole33-crumbs"><button type="button" data-ole-catalog-close>${esc(selectedCategory?.name||'Categories')}</button><span>›</span><strong>${esc(selectedTag)}</strong></div><h3>${esc(selectedTag)}</h3><p class="ole30-muted">${tagged.length} materials</p></div><div class="ole32-material-list">${tagged.map(x=>`<article class="ole32-material-row"><div><strong>${esc(x.name)}</strong>${x.notes?`<small>${esc(x.notes)}</small>`:''}</div><small>${esc(oleTags(x).join(' · '))}</small></article>`).join('')||'<p class="ole30-muted">No materials in this metadata group yet.</p>'}</div>`:`<div class="ole33-detail-top"><h3>${esc(selectedCategory?.name||'Categories')}</h3><p class="ole30-muted">Select a metadata group to see its materials.</p></div><div class="ole33-tag-grid">${selectedTags.map(tagCard).join('')||'<p class="ole30-muted">No metadata groups in this category yet. Assign existing metadata using its category selector.</p>'}</div>`;
  return `<div class="ole22 ole28 ole30 ole32">${header}<section class="card ole22-panel"><div class="ole30-top"><div><h3>Material catalog</h3><p class="ole30-muted">${catalog.length} materials · ${tags.length} metadata tags · ${categories.length} categories</p></div><div class="ole30-actions"><button type="button" class="secondary" data-ole-catalog-add-category>+ Add category</button><button type="button" data-ole-catalog-add-material>+ Add material</button><button type="button" data-ole-start-placement>Add materials to kits</button></div></div>
  ${state.oleCatalogForm==='category'?`<form id="oleCatalogCategoryForm" class="ole30-inline-form"><label>Category name<input name="name" maxlength="90" placeholder="e.g. Creative Arts" required autofocus></label><button type="submit">Save category</button><button type="button" class="secondary" data-ole-catalog-cancel>Cancel</button></form>`:''}
  ${state.oleCatalogForm==='material'?`<form id="oleCatalogForm" class="ole30-inline-form"><label>Material name<input name="name" maxlength="120" required></label><label>Kit metadata tags (comma separated)<input name="tags" placeholder="Art, Writing"></label><label>Notes<input name="notes"></label><button type="submit">Save material</button><button type="button" class="secondary" data-ole-catalog-cancel>Cancel</button></form>`:''}
  <label class="ole30-search">Find metadata or materials<input type="search" data-ole-catalog-search placeholder="Search tags or material names..." value="${esc(state.oleCatalogSearch||'')}"></label>
  <div class="ole32-split ole33-split"><aside class="ole32-left ole33-left"><div class="ole32-section-title">Categories</div><div class="ole33-category-list">${categoryList||'<p class="ole30-muted">No matching categories.</p>'}</div></aside><section class="ole32-right ole33-right" aria-label="Selected category contents">${details}</section></div>
  </section></div>`;
 }
 if(mode==='import')return `<div class="ole22 ole28 ole30">${header}<section class="card ole22-panel"><div class="ole30-top"><div><h3>Import materials</h3><p class="ole30-muted">Import material definitions and their kit metadata tags. This does not create physical inventory.</p></div></div><div class="ole30-import-layout"><div class="ole30-import-entry"><label>Choose a CSV file<input type="file" accept=".csv,text/csv" data-ole-csv></label><label>CSV contents<textarea class="ole-import-text" rows="11" placeholder="name,tags,notes">${esc(state.oleImportText||'')}</textarea></label><button type="button" data-ole-preview>Preview CSV</button></div><div class="ole30-import-help"><h3>CSV format</h3><p>Required column: <strong>name</strong></p><p>Optional columns: <strong>tags</strong>, <strong>notes</strong></p><p>Separate multiple metadata tags using a vertical bar (<code>|</code>).</p><pre>name,tags,notes
Paintbrushes,Art|Writing,
Magnifying glasses,Science,</pre><p>New metadata tags appear automatically in the Material Catalog under Uncategorized. You can move them into your custom category columns there.</p></div></div>${state.oleImportPreview?`<div class="ole30-import-preview"><div class="ole30-detail-head"><h3>Preview · ${state.oleImportPreview.length} materials</h3><button type="button" data-ole-import>Confirm import</button></div><div class="ole30-preview-table"><table><thead><tr><th>Material</th><th>Metadata tags</th><th>Notes</th></tr></thead><tbody>${state.oleImportPreview.slice(0,100).map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.tags.join(', '))}</td><td>${esc(x.notes||'')}</td></tr>`).join('')}</tbody></table></div>${state.oleImportPreview.length>100?'<p class="ole30-muted">Showing the first 100 rows; all previewed rows will import.</p>':''}</div>`:''}</section></div>`;
 if(mode==='edit'){
  const parent=items.find(x=>x.id===(edit?.parentId||state.oleNewParent));
  const kind=edit?.kind||state.oleNewKind||(!parent?'location':parent.kind==='location'?'shed':parent.kind==='shed'?'kit':parent.kind==='kit'?'material':'material');
  const parentKinds={location:[''],shed:['location'],kit:['shed'],bin:['shed'],material:['kit','bin'],toy:['shed','bin']};
  const validParents=items.filter(x=>(parentKinds[kind]||[]).includes(x.kind));
  const parentId=edit?.parentId||state.oleNewParent||'';
  const category=parent?.kind==='kit'?parent.name:items.find(x=>x.id===edit?.parentId)?.name||'';
  const options=kind==='kit'?kitTags:[];
  const catalogChoices=catalog.filter(x=>kind!=='material'||!category||oleTags(x).some(t=>t.toLowerCase()===category.toLowerCase()));
  const isStock=['material','toy'].includes(kind);
  const heading=edit?'Edit '+edit.name:({location:'Add location',shed:'Add shed',kit:'Add kit',material:'Add materials to kit',toy:'Add large toy'}[kind]||'Add item');
  const form=`<form id="curriculumOleForm" class="curriculum-form"><input type="hidden" name="itemId" value="${esc(edit?.id||'')}"><input type="hidden" name="kind" value="${esc(kind)}"><label class="curriculum-wide">${kind==='material'?'Material':kind==='kit'?'Kit category':'Name'}${kind==='material'?`<select name="name" required><option value="">Select a material</option>${catalogChoices.map(x=>`<option value="${esc(x.name)}" ${edit?.name===x.name?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`:kind==='kit'?`<select name="name" required><option value="">Choose kit category</option>${options.map(x=>`<option value="${esc(x)}" ${edit?.name===x?'selected':''}>${esc(x)} Kit</option>`).join('')}</select>`:`<input name="name" required maxlength="120" value="${esc(edit?.name||'')}" placeholder="${kind==='location'?'e.g. Preschool OLE':kind==='shed'?'e.g. Shed A':'Name'}">`}</label>${kind==='location'?'<input type="hidden" name="parentId" value="">':`<label class="curriculum-wide">Stored in / move to<select name="parentId">${validParents.map(x=>`<option value="${esc(x.id)}" ${x.id===parentId?'selected':''}>${esc(oleLocationLabel(x))}</option>`).join('')}</select></label>`}${isStock?`<label>Quantity<input type="number" name="quantity" min="0" max="1000000" step="1" value="${Number(edit?.quantity)||1}"></label><label>Condition<select name="condition">${['Good','Needs attention','Broken','Missing'].map(x=>`<option ${edit?.condition===x?'selected':''}>${x}</option>`).join('')}</select></label>`:''}<label class="curriculum-wide">Notes<textarea name="notes" rows="2">${esc(edit?.notes||'')}</textarea></label><div class="actions"><button type="submit">Save</button><button type="button" class="secondary" data-curriculum-cancel-ole>Cancel</button>${edit?`<button type="button" class="secondary" data-curriculum-remove-ole="${esc(edit.id)}">Remove</button>`:''}</div></form>`;
  return `<div class="ole22">${header}<section class="card ole22-panel"><h3>${esc(heading)}</h3><p class="helper">${kind==='material'?'Only materials tagged for this kit appear here. Add or edit tags in Material catalog.':'Create or update this part of the storage hierarchy.'}</p>${kind==='kit'&&!options.length?'<p class="helper">First import or add materials with kit categories in Material catalog.</p>':''}${form}</section></div>`;
 }
 const icon={location:'🌳',shed:'🏠',kit:'🧰',bin:'📦',material:'✂️',toy:'🧸'};
 const childMap=new Map();for(const item of items){const key=item.parentId||'';if(!childMap.has(key))childMap.set(key,[]);childMap.get(key).push(item);}
 for(const children of childMap.values())children.sort((a,b)=>a.name.localeCompare(b.name));
 const roots=(childMap.get('')||[]).filter(x=>x.kind==='location');
 let path=Array.isArray(state.oleSplitPath)?state.oleSplitPath:[];
 let location=roots.find(x=>x.id===path[0])||roots[0]||null;
 let shed=location?(childMap.get(location.id)||[]).find(x=>x.id===path[1]&&x.kind==='shed'):null;
 let kit=shed?(childMap.get(shed.id)||[]).find(x=>x.id===path[2]&&['kit','bin'].includes(x.kind)):null;
 const depth=kit?3:shed?2:location?1:0;
 const add=(kind,parent,label)=>manage?`<button type="button" class="ole28-add" data-ole-create="${esc(kind)}" data-ole-parent="${esc(parent||'')}">+ ${esc(label)}</button>`:'';
 const editBtn=x=>manage?`<button type="button" class="ole28-edit" data-curriculum-edit-ole="${esc(x.id)}" aria-label="Edit ${esc(x.name)}">✎ Edit</button>`:'';
 const pick=(x,level)=>`data-ole-split="${esc(x.id)}" data-ole-split-level="${level}"`;
 const crumb=(x,level)=>`<button type="button" class="ole28-crumb ${level===depth?'here':''}" ${pick(x,level)}>${icon[x.kind]||'📦'} ${esc(x.name)}</button>`;
 const back=depth>1?`<button type="button" class="ole28-back" ${pick(depth===3?shed:location,depth-1)}><span class="ole28-back-arrow">←</span><span><strong>Back to ${depth===3?'kits':'sheds'}</strong><small>${esc(depth===3?shed.name:location.name)}</small></span></button>`:'';
 const crumbs=location?`<div class="ole28-crumbs">${crumb(location,1)}${shed?`<span>›</span>${crumb(shed,2)}`:''}${kit?`<span>›</span>${crumb(kit,3)}`:''}</div>`:'';
 const direct=(id)=>(childMap.get(id)||[]);
 const entries=kit?direct(kit.id):shed?direct(shed.id):location?direct(location.id):[];
 const stockRow=x=>`<div class="ole28-stock"><span>${icon[x.kind]||'✂️'} <strong>${esc(x.name)}</strong></span><span class="ole28-quantity">Qty ${Number(x.quantity)||0}${x.condition&&x.condition!=='Good'?' · '+esc(x.condition):''}</span>${editBtn(x)}</div>`;
 const tile=(x,level)=>`<div class="ole28-tile"><button type="button" class="ole28-tile-main" ${pick(x,level)}><span class="ole28-tile-icon">${icon[x.kind]||'📦'}</span><strong>${esc(x.name)}${x.kind==='kit'&&!/kit$/i.test(x.name)?' Kit':''}</strong><small>${direct(x.id).length} items <span>›</span></small></button>${editBtn(x)}</div>`;
 const query=String(state.oleSearch||'').trim().toLowerCase();
 const matches=query?items.filter(x=>[x.name,x.notes,oleTags(x).join(' '),oleLocationLabel(x)].join(' ').toLowerCase().includes(query)):[];
 const results=matches.map(x=>`<div class="ole28-stock"><button type="button" class="ole28-result" data-ole-jump="${esc(x.id)}"><strong>${esc(x.name)}</strong><small>${esc(oleLocationLabel(x))}</small></button>${editBtn(x)}</div>`).join('');
 const left=roots.map(x=>`<div class="ole28-location ${location?.id===x.id?'active':''}"><button type="button" ${pick(x,1)}><span>🌳</span><strong>${esc(x.name)}</strong><span class="ole28-loc-count">${direct(x.id).filter(y=>y.kind==='shed').length} sheds</span></button>${editBtn(x)}</div>`).join('');
 let content='';
 if(kit){content=`<div class="ole28-section-head"><h3>Materials in ${esc(kit.name)}${kit.kind==='kit'&&!/kit$/i.test(kit.name)?' Kit':''}</h3>${add('material',kit.id,'Add materials to kit')}</div><div class="ole28-stock-list">${entries.filter(x=>['material','toy'].includes(x.kind)).map(stockRow).join('')||'<p class="ole28-empty">No materials in this kit yet.</p>'}</div>`;}
 else if(shed){const containers=entries.filter(x=>['kit','bin'].includes(x.kind));const loose=entries.filter(x=>!['kit','bin'].includes(x.kind));content=`<div class="ole28-section-head"><h3>Kits and bins in ${esc(shed.name)}</h3><div class="ole28-buttons">${add('kit',shed.id,'Add kit')}${add('bin',shed.id,'Add bin')}${add('toy',shed.id,'Add loose material')}</div></div><div class="ole28-tiles">${containers.map(x=>tile(x,3)).join('')||'<p class="ole28-empty">No kits or bins yet.</p>'}</div>${loose.length?`<div class="ole28-section-head"><h3>Loose materials in shed</h3></div><div class="ole28-stock-list">${loose.map(stockRow).join('')}</div>`:''}`;}
 else if(location){const sheds=entries.filter(x=>x.kind==='shed');content=`<div class="ole28-section-head"><h3>Sheds in ${esc(location.name)}</h3>${add('shed',location.id,'Add shed')}</div><div class="ole28-tiles">${sheds.map(x=>tile(x,2)).join('')||'<p class="ole28-empty">No sheds here yet.</p>'}</div>`;}
 else content='<p class="ole28-empty">Add a location to begin.</p>';
 const toggle=can?`<button type="button" class="ole24-mode ${manage?'active':''}" data-ole-manage-toggle aria-pressed="${manage}">${manage?'✓ Done editing':'✎ Edit mode'}</button>`:'';
 return `<div class="ole22 ole28">${header}<section class="card ole22-panel"><div class="ole28-toolbar"><label class="ole28-search"><span>Search inventory</span><input type="search" data-ole-search placeholder="Search locations, kits, materials..." value="${esc(state.oleSearch||'')}"></label>${toggle}</div>${query?`<div class="ole28-section-head"><h3>${matches.length} search results</h3></div><div class="ole28-stock-list">${results||'<p class="ole28-empty">No matching items.</p>'}</div>`:`<div class="ole28-split"><aside class="ole28-sidebar"><div class="ole28-section-head"><h3>Outdoor locations</h3>${add('location','','Add location')}</div><div class="ole28-location-list">${left||'<p class="ole28-empty">No locations yet.</p>'}</div></aside><div class="ole28-main"><div class="ole28-navigation">${back}${crumbs}</div>${content}</div></div>`}</section></div>`;
}
function renderCurriculumPrintables() {return `<section class="card"><h2>Curriculum printables</h2><p class="helper">Starter printable: a clean storage inventory list for your current school's OLE kits. Label templates and bin-specific designs can be added here later.</p><button type="button" data-curriculum-print>Print OLE inventory</button></section>`;}
async function submitCurriculumForm(form) {
  if (form.id==='curriculumWizardForm') {if(!curriculumCanEdit())throw Error('Permission denied.');curriculumWizardCapture(form);if(state.curriculumWizard.step===3)await curriculumWizardSave();else{state.curriculumWizard.step++;renderCurriculum();}return;}
  if(form.id==='oleCatalogCategoryForm'){
    if(!curriculumCanEdit())throw Error('Permission denied');
    const name=String(new FormData(form).get('name')||'').trim();if(!name)throw Error('Enter a category name.');
    const schoolId=curriculumActiveSchool();
    if((state.oleCatalogCategories||[]).some(x=>x.schoolId===schoolId&&x.name.toLowerCase()===name.toLowerCase()))throw Error('That category already exists.');
    await setDoc(doc(collection(db,'curriculumOleCatalog')),{recordType:'category',name,tags:[],schoolId,updatedAt:serverTimestamp()});
    state.oleCatalogForm='';await loadCurriculumData(true);renderCurriculum();showToast('Category added.');return;
  }
  if(form.id==='oleCatalogForm'){if(!curriculumCanEdit())throw Error('Permission denied');const d=Object.fromEntries(new FormData(form));const name=String(d.name||'').trim();if(!name)throw Error('Enter material name');const schoolId=curriculumActiveSchool();const tags=String(d.tags||'').split(',').map(x=>x.trim()).filter(Boolean);const existing=(state.oleCatalog||[]).find(x=>x.schoolId===schoolId&&x.name.toLowerCase()===name.toLowerCase());await setDoc(doc(db,'curriculumOleCatalog',existing?.id||doc(collection(db,'curriculumOleCatalog')).id),{name,tags,notes:String(d.notes||''),schoolId,updatedAt:serverTimestamp()},{merge:true});state.oleCatalogForm='';await loadCurriculumData(true);renderCurriculum();showToast('Material catalog updated.');return;}
  if (form.id==='curriculumFeedbackForm') {
    const schoolId=curriculumActiveSchool(); if (!schoolId) throw new Error('Your account needs a school assignment.');
    const data=Object.fromEntries(new FormData(form));
    const id=doc(collection(db,'curriculumFeedback')).id;
    await setDoc(doc(db,'curriculumFeedback',id),{...data,schoolId,authorUid:state.session.uid,authorName:makeDisplayName(state.session),createdDate:new Date().toISOString().slice(0,10),createdAt:serverTimestamp()});
    state.curriculumFeedbackMode=''; await loadCurriculumData(true); showToast('Feedback submitted. Thank you!'); renderCurriculum(); return;
  }
  if (!curriculumCanEdit()) throw new Error('You do not have permission to edit OLE kits.');
  const data=Object.fromEntries(new FormData(form)); const schoolId=curriculumActiveSchool();
  if (!schoolId) throw new Error('Select a school first.');
  if (data.kind==='location' && data.parentId) throw new Error('Locations must be top level.');
  if (data.kind!=='location' && !data.parentId) throw new Error('Choose where this item is stored.');
  const items=curriculumOleForSchool(), parent=items.find(x=>x.id===data.parentId);
  const allowed={shed:['location'],kit:['shed'],bin:['shed'],toy:['shed','bin'],material:['kit','bin']};
  if (data.kind!=='location' && !allowed[data.kind]?.includes(parent?.kind)) throw new Error('Choose a valid parent: sheds in locations, kits in sheds, and materials in kits.');
  if (data.itemId && data.itemId===data.parentId) throw new Error('An item cannot contain itself.');
  if(data.itemId){let ancestor=parent;const seen=new Set();while(ancestor&&!seen.has(ancestor.id)){if(ancestor.id===data.itemId)throw Error('Cannot move a container inside itself or its descendants.');seen.add(ancestor.id);ancestor=items.find(x=>x.id===ancestor.parentId);}}
  const catalogEntry=(state.oleCatalog||[]).find(x=>x.schoolId===schoolId&&x.name===data.name);const tags=catalogEntry?oleTags(catalogEntry):oleTags(items.find(x=>x.id===data.itemId)||{});const quantity=Number(data.quantity||0);if(!Number.isInteger(quantity)||quantity<0||quantity>1000000)throw Error('Enter a valid quantity.');
  const id=data.itemId||doc(collection(db,'curriculumOle')).id;
  await setDoc(doc(db,'curriculumOle',id),{kind:data.kind,name:data.name.trim(),parentId:data.parentId||'',notes:data.notes.trim(),tags,quantity,condition:data.condition||'Good',schoolId,updatedBy:state.session.uid,updatedAt:serverTimestamp()},{merge:true});
  if(data.itemId){const prior=items.find(x=>x.id===data.itemId);if(prior&&(prior.parentId!==data.parentId||Number(prior.quantity||0)!==quantity||prior.condition!==data.condition)){await setDoc(doc(collection(db,'curriculumOleHistory')),{schoolId,itemId:id,itemName:data.name.trim(),oldParentId:prior.parentId||'',newParentId:data.parentId||'',oldQuantity:Number(prior.quantity)||0,newQuantity:quantity,oldCondition:prior.condition||'Good',newCondition:data.condition,actorUid:state.session.uid,at:serverTimestamp()});}}
  state.curriculumOleEditId='';state.oleWorkspaceMode='storage'; await loadCurriculumData(true); showToast('OLE inventory saved.'); renderCurriculum();
}
function parseOleCsv(raw){const lines=String(raw||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());if(lines.length<2)throw Error('CSV must include a header and at least one row.');const split=line=>{const out=[];let value='',quote=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quote&&line[i+1]==='"'){value+='"';i++;}else quote=!quote;}else if(c===','&&!quote){out.push(value.trim());value='';}else value+=c;}out.push(value.trim());return out;};const header=split(lines[0]).map(x=>x.toLowerCase());if(!header.includes('name'))throw Error('CSV requires a name column.');if(lines.length>501)throw Error('Import up to 500 rows at a time.');return lines.slice(1).map(line=>{const cells=split(line);const get=k=>cells[header.indexOf(k)]||'';return {name:get('name').slice(0,120),tags:get('tags').split('|').map(x=>x.trim()).filter(Boolean),notes:get('notes').slice(0,2000)};}).filter(x=>x.name);}
async function moveOleCatalogTag(tag,categoryId){
 if(!curriculumCanEdit())return;
 const schoolId=curriculumActiveSchool();const categories=(state.oleCatalogCategories||[]).filter(x=>x.schoolId===schoolId);
 const destination=categories.find(x=>x.id===categoryId);
 if(categoryId&&!destination)throw Error('Category not found.');
 const affected=categories.filter(c=>(c.tags||[]).includes(tag)||(destination&&c.id===destination.id));
 for(const cat of affected){const tags=(cat.tags||[]).filter(x=>x!==tag);if(cat.id===categoryId)tags.push(tag);await setDoc(doc(db,'curriculumOleCatalog',cat.id),{tags,updatedAt:serverTimestamp()},{merge:true});}
 await loadCurriculumData(true);renderCurriculum();showToast('Metadata category updated.');
}
async function handleCurriculumClick(e) {
  if(e.target.closest('[data-ole-catalog-add-category]')){state.oleCatalogForm='category';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-catalog-add-material]')){state.oleCatalogForm='material';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-catalog-cancel]')){state.oleCatalogForm='';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-catalog-close]')){state.oleCatalogTag='';renderCurriculum();return true;}
  const catalogCategory=e.target.closest('[data-ole-catalog-category]');if(catalogCategory){state.oleCatalogCategory=catalogCategory.dataset.oleCatalogCategory;state.oleCatalogTag='';renderCurriculum();return true;}
  const catalogTag=e.target.closest('[data-ole-catalog-tag]');if(catalogTag){state.oleCatalogTag=state.oleCatalogTag===catalogTag.dataset.oleCatalogTag?'':catalogTag.dataset.oleCatalogTag;renderCurriculum();return true;}

  if(e.target.closest('[data-ole-manage-toggle]')){if(!curriculumCanEdit())return true;state.oleManageMode=!state.oleManageMode;renderCurriculum();return true;}
  const splitPick=e.target.closest('[data-ole-split]');if(splitPick){const id=splitPick.dataset.oleSplit;const level=Number(splitPick.dataset.oleSplitLevel);const item=curriculumOleForSchool().find(x=>x.id===id);if(item){const trail=oleTrail(item).map(x=>x.id);state.oleSplitPath=trail.slice(0,level);state.oleSearch='';renderCurriculum();}return true;}
  const create=e.target.closest('[data-ole-create]');if(create){if(!curriculumCanEdit())return true;state.curriculumOleEditId='';state.oleNewKind=create.dataset.oleCreate;state.oleNewParent=create.dataset.oleParent||'';state.oleWorkspaceMode='edit';renderCurriculum();return true;}
  const expand=e.target.closest('[data-ole-expand]');if(expand){const id=expand.dataset.oleExpand;const items=curriculumOleForSchool();const item=items.find(x=>x.id===id);if(!item)return true;const trail=oleTrail(item).map(x=>x.id);const path=state.oleExpandedPath||[];state.oleExpandedPath=path.includes(id)?trail.slice(0,-1):trail;renderCurriculum();return true;}
  const jump=e.target.closest('[data-ole-jump]');if(jump){const item=curriculumOleForSchool().find(x=>x.id===jump.dataset.oleJump);if(item){state.oleSplitPath=oleTrail(item).map(x=>x.id);state.oleSearch='';renderCurriculum();}return true;}
  const oleMode=e.target.closest('[data-ole-mode]')?.dataset.oleMode;if(oleMode){state.oleWorkspaceMode=oleMode;if(oleMode!=='edit')state.curriculumOleEditId='';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-start-placement]')){state.oleWorkspaceMode='storage';state.oleSelectedId='';state.oleSearch='';renderCurriculum();return true;}
  const toyParent=e.target.closest('[data-ole-add-toy]')?.dataset.oleAddToy;if(toyParent){state.oleNewParent=toyParent;state.oleNewKind='toy';state.curriculumOleEditId='';state.oleWorkspaceMode='edit';renderCurriculum();return true;}
  const newNode=e.target.closest('[data-ole-new]')?.dataset.oleNew;
  if(newNode){if(!curriculumCanEdit())return true;state.curriculumOleEditId='';state.oleNewParent=newNode==='root'?'':newNode;state.oleNewKind='';state.oleWorkspaceMode='edit';renderCurriculum();return true;}
  const stock=e.target.closest('[data-ole-stock]')?.dataset.oleStock;
  if(stock){if(!curriculumCanEdit())return true;state.curriculumOleEditId='';state.oleNewKind='material';state.oleNewParent='';state.oleWorkspaceMode='edit';renderCurriculum();const name=document.querySelector('#curriculumOleForm [name="name"]');if(name)name.value=stock;return true;}
  const addInside=e.target.closest('[data-ole-add-inside]')?.dataset.oleAddInside;if(addInside){state.oleSelectedId=addInside;state.curriculumOleEditId='';state.oleWorkspaceMode='edit';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-root]')){state.oleSelectedId='';state.oleSearch='';renderCurriculum();return true;}
  const open=e.target.closest('[data-ole-open]')?.dataset.oleOpen;if(open){state.oleSelectedId=open;state.oleSearch='';renderCurriculum();return true;}
  if(e.target.closest('[data-ole-preview]')){try{state.oleImportText=document.querySelector('.ole-import-text')?.value||'';state.oleImportPreview=parseOleCsv(state.oleImportText);renderCurriculum();}catch(err){showToast(err.message);}return true;}
  if(e.target.closest('[data-ole-import]')){if(!curriculumCanEdit())return true;const rows=state.oleImportPreview||[];if(!rows.length)return true;if(!confirm(`Import ${rows.length} material definitions?`))return true;const schoolId=curriculumActiveSchool();for(const row of rows){const existing=(state.oleCatalog||[]).find(x=>x.schoolId===schoolId&&x.name.toLowerCase()===row.name.toLowerCase());await setDoc(doc(db,'curriculumOleCatalog',existing?.id||doc(collection(db,'curriculumOleCatalog')).id),{...row,schoolId,updatedAt:serverTimestamp()},{merge:true});}state.oleImportPreview=null;state.oleImportText='';await loadCurriculumData(true);renderCurriculum();showToast('Catalog imported.');return true;}
  if(e.target.closest('[data-curriculum-add-location]')){if(!curriculumCanEdit())return true;state.curriculumWizard={step:0,name:'',sheds:[]};renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-wizard-cancel]')){state.curriculumWizard=null;renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-wizard-back]')){state.curriculumWizard.step=Math.max(0,state.curriculumWizard.step-1);renderCurriculum();return true;}
  const tab=e.target.closest('[data-curriculum-tab]')?.dataset.curriculumTab;
  if(tab){if(tab!=='weeklyThemes') await loadCurriculumData();state.curriculumTab=tab;state.curriculumOleEditId='';state.curriculumFeedbackMode='';renderCurriculum();return true;}
  const edit=e.target.closest('[data-curriculum-edit-ole]')?.dataset.curriculumEditOle;
  if(edit){if(!curriculumCanEdit())return true;state.curriculumOleEditId=edit;state.oleNewParent='';state.oleWorkspaceMode='edit';renderCurriculum();const item=curriculumOleForSchool().find(x=>x.id===edit);const select=document.querySelector('#curriculumOleForm [name="parentId"]');if(select&&item)select.value=item.parentId||'';return true;}
  const remove=e.target.closest('[data-curriculum-remove-ole]')?.dataset.curriculumRemoveOle;
  if(remove){if(!curriculumCanEdit())return true;const descendants=state.curriculumOle.some(x=>x.parentId===remove);if(descendants){showToast('Remove the contents of this item first.');return true;}if(confirm('Remove this OLE item?')){await deleteDoc(doc(db,'curriculumOle',remove));await loadCurriculumData(true);renderCurriculum();}return true;}
  if(e.target.closest('[data-curriculum-cancel-ole]')){state.curriculumOleEditId='';state.oleWorkspaceMode='storage';renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-edit-themes]')){if(!curriculumCanEdit())return true;state.curriculumEditingThemes=!state.curriculumEditingThemes;renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-feedback-submit]')){state.curriculumFeedbackMode='submit';renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-feedback-list]')){state.curriculumFeedbackMode='';renderCurriculum();return true;}
  if(e.target.closest('[data-curriculum-print]')){const items=curriculumOleForSchool();const school=state.schools.find(x=>x.id===curriculumActiveSchool());const win=window.open('','_blank');if(!win){showToast('Allow pop-ups to print the inventory.');return true;}win.document.write(`<html><head><title>OLE Inventory</title><style>body{font:14px Arial;padding:28px;color:#243b2c}h1{border-bottom:2px solid #63806b;padding-bottom:12px}li{margin:9px 0}</style></head><body><h1>OLE Inventory · ${curriculumEsc(school?.name||'School')}</h1><ul>${items.map(x=>`<li>${curriculumEsc(x.kind)}: ${curriculumEsc(x.name)} ${x.notes?'— '+curriculumEsc(x.notes):''}</li>`).join('')}</ul></body></html>`);win.document.close();win.focus();win.print();return true;}
  return false;
}
document.addEventListener('input',e=>{if(e.target.matches('[data-ole-catalog-search]')){state.oleCatalogSearch=e.target.value;const pos=e.target.selectionStart;renderCurriculum();const input=document.querySelector('[data-ole-catalog-search]');if(input){input.focus();input.setSelectionRange(pos,pos);}return;}if(e.target.matches('[data-ole-search]')){state.oleSearch=e.target.value;const pos=e.target.selectionStart;renderCurriculum();const input=document.querySelector('[data-ole-search]');if(input){input.focus();input.setSelectionRange(pos,pos);}}});
document.addEventListener('change',async e=>{if(e.target.matches('[data-ole-catalog-move]')){try{await moveOleCatalogTag(e.target.dataset.oleCatalogMove,e.target.value);}catch(err){showToast(err.message);}return;}if(e.target.matches('[data-ole-csv]')){const f=e.target.files?.[0];if(f){if(f.size>500000){showToast('CSV too large.');return;}state.oleImportText=await f.text();const ta=document.querySelector('.ole-import-text');if(ta)ta.value=state.oleImportText;}}});
document.addEventListener('change',e=>{if(e.target.matches('[data-curriculum-school]')){state.curriculumSchoolId=e.target.value;state.curriculumOleEditId='';renderCurriculum();}});


// Weather Watch v291: manual-only. No timers, background polling, or automatic weather-code assignment.
let weatherSelectedSchool = "";
let weatherRecord = null;
let weatherUnsubscribe = null;
let weatherBusy = false;
let weatherError = "";
const weatherCodeNames = { green:"Green — Normal outdoor play", yellow:"Yellow — Use caution", red:"Red — Keep children indoors", unset:"Not set" };
function weatherSchoolId() {
  const ids=allowedSchoolIds();
  return ids.includes(weatherSelectedSchool) ? weatherSelectedSchool : activeSchoolContext();
}
function weatherCanManage() { return isLeaderOrAdmin(state.session); }
function weatherDateText(value) {
  const date=value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'}) : 'Never';
}
function weatherEsc(v) { return escapeHtml(String(v??'')); }
function watchWeatherDocument() {
  if(weatherUnsubscribe){weatherUnsubscribe();weatherUnsubscribe=null;}
  weatherRecord=null;weatherError='';
  const schoolId=weatherSchoolId();
  if(!schoolId||!state.session)return;
  weatherUnsubscribe=onSnapshot(doc(db,'campusWeather',schoolId), snap=>{
    weatherRecord=snap.exists()?snap.data():{};
    updateWeatherHeader();if(state.currentView==='weatherWatch')renderWeatherWatch();
  },err=>{weatherError='Could not load weather: '+err.message;updateWeatherHeader();if(state.currentView==='weatherWatch')renderWeatherWatch();});
}
function renderWeatherHeader(){
  if(!canOpenTool(state.session,"weatherWatch"))return "";
  if(!weatherUnsubscribe && state.session && weatherSchoolId())queueMicrotask(()=>{if(!weatherUnsubscribe&&state.session)watchWeatherDocument();});
  const r=weatherRecord||{}, rd=r.readings||{}, code=['green','yellow','red'].includes(r.code)?r.code:'unset';
  const updated=r.refreshedAt?.toDate?.() || (r.refreshedAt?new Date(r.refreshedAt):null);
  const age=updated&&!isNaN(updated.getTime())?Date.now()-updated.getTime():Infinity;
  const stale=age>30*60*1000;
  const f=Number.isFinite(rd.temperatureC)?Math.round(rd.temperatureC*9/5+32)+'°F':'—';
  const time=updated&&!isNaN(updated.getTime())?updated.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'Never';
  const label=code==='unset'?'Not set':code[0].toUpperCase()+code.slice(1);
  return `<span class="vv-weather-strip weather-${code}" title="Campus weather status · ${stale?'Readings may be outdated':'Latest available readings'}"><span class="vv-weather-dot"></span><b>${label}</b><span class="vv-weather-temp">${f}</span><small>${stale?'⚠ ':''}Updated ${time}</small>${weatherCanManage()?`<button type="button" class="vv-weather-refresh" data-weather-refresh aria-label="Refresh campus weather" title="Fetch latest weather">${weatherBusy?'…':'↻'}</button>`:''}<button type="button" class="vv-weather-details" data-tool="weatherWatch" title="Weather settings and details" aria-label="Weather details">⋯</button></span>`;
}
function updateWeatherHeader(){
  const current=document.querySelector('.vv-weather-strip');if(!current)return;
  const holder=document.createElement('div');holder.innerHTML=renderWeatherHeader();
  if(holder.firstElementChild)current.replaceWith(holder.firstElementChild);
}
function weatherFieldText(name){return document.querySelector(`[data-weather-${name}]`)?.value?.trim()||'';}
function renderWeatherWatch() {
  const schoolId=weatherSchoolId();
  if(!schoolId){$app.innerHTML=pageShell('<section class="card">No assigned campus.</section>');return;}
  if(!weatherUnsubscribe)watchWeatherDocument();
  const r=weatherRecord||{};const canManage=weatherCanManage();
  const status=['green','yellow','red'].includes(r.code)?r.code:'unset';
  const readings=r.readings||{};
  const celsius=readings.temperatureC;
  const temp=Number.isFinite(celsius)?`${Math.round(celsius*9/5+32)}°F`:'—';
  const feels=Number.isFinite(readings.feelsLikeC)?`${Math.round(readings.feelsLikeC*9/5+32)}°F`:'—';
  const schoolTabs=allowedSchoolIds().length>1?`<div class="weather-tabs">${allowedSchoolIds().map(id=>`<button type="button" class="${id===schoolId?'active':''}" data-weather-school="${weatherEsc(id)}">${weatherEsc(getSchoolNameById(id))}</button>`).join('')}</div>`:'';
  $app.innerHTML=pageShell(`<section class="card weather-watch"><div class="tool-heading-row"><div><h2>☀ Weather Watch</h2><p class="helper">Campus-wide outdoor play guidance · refresh on demand</p></div><span class="weather-pill">Auto-update OFF</span></div>${schoolTabs}
  <div class="weather-status weather-${status}"><div><span class="weather-label">CURRENT CAMPUS CODE</span><h2>${weatherCodeNames[status]}</h2><p>${r.codeReason?weatherEsc(r.codeReason):'A leader has not recorded a reason or status yet.'}</p></div></div>
  <div class="weather-metrics"><div><small>Temperature</small><strong>${temp}</strong></div><div><small>Feels like</small><strong>${feels}</strong></div><div><small>Wind</small><strong>${Number.isFinite(readings.windKph)?Math.round(readings.windKph/1.60934)+' mph':'—'}</strong></div><div><small>Humidity</small><strong>${Number.isFinite(readings.humidity)?Math.round(readings.humidity)+'%':'—'}</strong></div></div>
  <div class="weather-meta"><div><b>Last successful weather refresh:</b> ${weatherDateText(r.refreshedAt)}</div><div><b>Observation recorded:</b> ${weatherDateText(readings.observedAt)}</div><div><b>Code last set:</b> ${weatherDateText(r.codeUpdatedAt)} ${r.codeUpdatedByName?'by '+weatherEsc(r.codeUpdatedByName):''}</div><div><b>Weather source:</b> National Weather Service (NWS)</div></div>
  ${r.refreshedAt?.toDate && Date.now()-r.refreshedAt.toDate().getTime()>30*60*1000?'<p class="weather-warning">⚠ Weather readings are over 30 minutes old. Do not treat them as current.</p>':''}
  ${weatherError?`<p class="weather-warning">${weatherEsc(weatherError)}</p>`:''}
  <p class="helper">Refresh calculates a temperature-based guidance color. It does not check air quality, precipitation, or playground conditions; leaders must assess those separately.</p>
  ${canManage?`<div class="weather-editor"><h3>Leader controls</h3><div class="weather-editor-row"><button type="button" data-weather-refresh ${weatherBusy?'disabled':''}>${weatherBusy?'Refreshing…':'↻ Refresh weather now'}</button><span class="helper">Fetches observations and calculates a temperature-based guidance color. No scheduled requests.</span></div>
  <div class="weather-editor-grid"><label>Outdoor play code<select data-weather-code><option value="unset">Select a code</option>${['green','yellow','red'].map(code=>`<option value="${code}" ${status===code?'selected':''}>${weatherCodeNames[code]}</option>`).join('')}</select></label><label>Reason / notes<input data-weather-reason maxlength="240" placeholder="Why this code?" value="${weatherEsc(r.codeReason||'')}"></label></div><button type="button" data-weather-save ${weatherBusy?'disabled':''}>Save campus code</button>
  <details class="weather-location"><summary>Weather station location setup</summary><p class="helper">Enter the campus coordinates once to enable live NWS readings. Coordinates are not automatically inferred.</p><div class="weather-editor-grid"><label>Latitude<input type="number" step="any" min="-90" max="90" data-weather-lat value="${weatherEsc(r.latitude??'')}"></label><label>Longitude<input type="number" step="any" min="-180" max="180" data-weather-lon value="${weatherEsc(r.longitude??'')}"></label></div><button type="button" class="secondary" data-weather-save-location>Save coordinates</button></details>
  <div class="weather-future"><b>Automatic updates (future)</b><p class="helper">Off for Phase 1. A scheduled 15-minute refresh can be added later with a server-side Firebase function.</p><label><input type="checkbox" disabled> Enable automatic updates (not available yet)</label></div></div>`:'<p class="helper">Only leaders and owners can refresh weather or change the campus code.</p>'}</section>`);
}
async function saveWeatherLocation(){
  if(!weatherCanManage())return;
  const lat=Number(weatherFieldText('lat'));const lon=Number(weatherFieldText('lon'));
  if(!weatherFieldText('lat')||!weatherFieldText('lon')||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){weatherError='Enter valid latitude and longitude.';renderWeatherWatch();return;}
  try{await setDoc(doc(db,'campusWeather',weatherSchoolId()),{latitude:lat,longitude:lon,locationUpdatedAt:serverTimestamp()}, {merge:true});weatherError='';showToast('Weather location saved.');}
  catch(err){weatherError=err.message;renderWeatherWatch();}
}
async function saveWeatherCode(){
  if(!weatherCanManage()||weatherBusy)return;
  const code=weatherFieldText('code');const reason=weatherFieldText('reason');
  if(!['green','yellow','red'].includes(code)||!reason){weatherError='Select a color and enter a reason before saving.';renderWeatherWatch();return;}
  try{await setDoc(doc(db,'campusWeather',weatherSchoolId()),{code,codeReason:reason,codeUpdatedAt:serverTimestamp(),codeUpdatedBy:auth.currentUser?.uid||'',codeUpdatedByName:[state.session?.firstName,state.session?.lastName].filter(Boolean).join(' ')},{merge:true});weatherError='';showToast('Campus weather code saved.');}
  catch(err){weatherError=err.message;renderWeatherWatch();}
}
async function refreshWeatherNow(){
  if(!weatherCanManage()||weatherBusy)return;
  const schoolId=weatherSchoolId();const r=weatherRecord||{};
  if(!Number.isFinite(r.latitude)||!Number.isFinite(r.longitude)){weatherError='Set campus coordinates in Weather details first.';showToast(weatherError);if(state.currentView==='weatherWatch')renderWeatherWatch();return;}
  weatherBusy=true;weatherError='';updateWeatherHeader();if(state.currentView==='weatherWatch')renderWeatherWatch();
  try{
    const getJson=async url=>{const res=await fetch(url,{headers:{Accept:'application/geo+json'}});if(!res.ok)throw new Error('NWS returned '+res.status);return res.json();};
    const point=await getJson(`https://api.weather.gov/points/${r.latitude},${r.longitude}`);
    const stations=await getJson(point.properties?.observationStations);
    const stationUrls=(stations.features||[]).map(s=>s.id).filter(u=>typeof u==='string'&&u.startsWith('https://api.weather.gov/')).slice(0,8);
    if(!stationUrls.length)throw new Error('No NWS observation stations found.');
    let stationUrl=null,p=null;
    for(const url of stationUrls){
      try{
        const latest=await getJson(url+'/observations/latest');
        const observation=latest.properties||{};
        const age=Date.now()-Date.parse(observation.timestamp||'');
        if(Number.isFinite(observation.temperature?.value)&&Number.isFinite(age)&&age>=0&&age<=3*60*60*1000){
          stationUrl=url;p=observation;break;
        }
      }catch(e){console.warn('Weather station unavailable:',url,e);}
    }
    if(!p)throw new Error('No usable temperature observation from the nearest 8 NWS stations in the past 3 hours. Try again later.');
    const temp=Number(p.temperature.value);const heat=p.heatIndex?.value;const chill=p.windChill?.value;
    const readings={temperatureC:temp,feelsLikeC:Number.isFinite(heat)?heat:Number.isFinite(chill)?chill:temp,windKph:Number.isFinite(p.windSpeed?.value)?p.windSpeed.value: null,humidity:Number.isFinite(p.relativeHumidity?.value)?p.relativeHumidity.value:null,observedAt:p.timestamp,station:stationUrl};
    const apparentF=(Number.isFinite(readings.feelsLikeC)?readings.feelsLikeC:temp)*9/5+32;
    // Temperature-only guidance bands. Not a substitute for full NC Weather Watch, AQI, precipitation or local judgment.
    const suggested=apparentF<=15||apparentF>=105?'red':apparentF<=32||apparentF>=90?'yellow':'green';
    await setDoc(doc(db,'campusWeather',schoolId),{readings,code:suggested,codeReason:'Temperature-based guidance only; check air quality, precipitation and local conditions.',codeUpdatedAt:serverTimestamp(),refreshedAt:serverTimestamp(),source:'NWS',autoUpdateEnabled:false},{merge:true});
    showToast('Weather updated. Temperature-based code calculated; check other conditions.');
  }catch(err){weatherError='Refresh failed: '+err.message;showToast(weatherError);}
  finally{weatherBusy=false;updateWeatherHeader();if(state.currentView==='weatherWatch')renderWeatherWatch();}
}

const spacesTool=createSpaces({app:$app,db,collection,doc,getDocs,setDoc,updateDoc,runTransaction,serverTimestamp,query,orderBy,limit,exit:()=>renderHome(),esc:escapeHtml,schools:()=>state.schools,ids:()=>allowedSchoolIds(),session:()=>state.session,admin:()=>canUseSystemAdmin(state.session),manageVersions:()=>canUseLeadership(state.session)||hasViewedRole(state.session,["doso"]),view:()=>state.currentView,shell:pageShell,toast:showToast});
const musicTool=createMusic({app,db,session:()=>state.session,pageShell,toast:showToast,isOpen:()=>state.currentView==="music" && !!state.session});
const notesTool=createNotes({db,session:()=>state.session,pageShell,toast:showToast});
const linksTool=createLinksTool({
  db,session:()=>state.session,users:()=>state.users,
  schoolIds:()=>allowedSchoolIds(),schoolName:getSchoolNameById,
  notify:createNotification,pageShell,escapeHtml,toast:showToast
});

function renderCurrentView() {
  if(state.currentView!=="notes") notesTool.close();
  if(state.currentView!=="links")linksTool.close();
  if (state.publicShareView === "signup") {
    if(leaderPilotEnabled){state.publicShareView=null;renderLanding();return;}
    renderPublicSignupPage();
    return;
  }
  if (state.publicShareView) {
    renderPublicSharePage(state.publicShareView).catch(err => { console.error(err); renderLanding(); });
    return;
  }
  if (!state.session) {
    renderLanding();
    return;
  }

  if(state.session?.pilotEnabled&&!state.session.passwordSet){renderPilotPasswordSetup();return;}
  if (isOnboardingRequired(state.session) && state.currentView !== "onboarding") {
    renderOnboardingPage();
    return;
  }

  if (state.currentView === "onboarding") {
    renderOnboardingPage();
    return;
  }

  if (state.currentView === "appCamera") {renderAppCamera();return;}
  if (state.currentView === "profile") {
    renderProfileHome();
    return;
  }

  if (["maps","spaces"].includes(state.currentView)) { spacesTool.render(); return; }
  if (state.currentView === "music") { musicTool.render(); return; }
  if (state.currentView === "notes") { notesTool.render(); return; }
  if (state.currentView === "links") { linksTool.render(); return; }
  if (state.currentView === "weatherWatch") { renderWeatherWatch(); return; }
  if (state.currentView === "events") { eventsTool.render(); return; }
  if (state.currentView === "curriculum") { renderCurriculum(); return; }

  if (state.currentView === "leadership") {
    renderLeadership();
    return;
  }

  if (state.currentView === "systemAdmin" || state.currentView === "admin") {
    renderSystemAdmin();
    return;
  }

  if (state.currentView === "ownersPanel") {
    renderOwnersPanel();
    return;
  }

  if (state.currentView === "moneyRequests") {
    renderMoneyRequestsTool();
    return;
  }
  if (state.currentView === "coreChampion") { renderCoreChampionTool(); return; }
  if (state.currentView === "villageForms") { if(!document.getElementById("village-forms-root")) villageForms.open().catch(showToast); return; }
  if (state.currentView === "huddle") { if(!document.getElementById("huddle-root")) huddle.open().catch(showToast); return; }
  if (state.currentView === "campusCares") { renderCampusCaresTool(); return; }
  if (state.currentView === "photoPrint") { renderPhotoPrintTool(); return; }
  if (state.currentView === "notificationSettings") { renderNotificationSettings(); return; }

  if (state.currentView === "villageVoice") {
    renderVillageVoiceTool();
    return;
  }

  renderHome();
}

function render() {
  renderCurrentView();
}


$app.addEventListener("input", async (e) => {
  if(e.target.matches('[data-shortcut-rename-input]')){shortcutUi.draft=e.target.value;const action=e.target.closest('.vv-shortcut')?.querySelector('[data-shortcut-rename-action]');const item=(getToolPrefs().shortcuts||[]).find(x=>x.id===shortcutUi.rename);if(action&&item){const changed=shortcutUi.draft.trim()!==item.label;action.textContent=changed?'✓':'×';action.title=changed?'Save name':'Cancel rename';action.classList.toggle('changed',changed);}return;}
  if (eventsTool.input(e)) return;
  if (state.currentView !== "photoPrint") return;
  const editableTextId = e.target.closest?.("[data-photo-text-content]")?.dataset.photoTextContent;
  if (editableTextId) {
    const t = (state.photoPrint.texts || []).find(x => x.id === editableTextId);
    if (!t) return;
    state.photoPrint.selectedId = editableTextId;
    state.photoPrint.selectedType = "text";
    t.text = e.target.innerText || "";
    const ribbonInput = document.querySelector(`[data-photo-text-ribbon] [data-photo-text-prop="text"]`);
    if (ribbonInput && ribbonInput !== e.target) ribbonInput.value = t.text;
    clearTimeout(state.photoPrintTextSaveTimer);
    state.photoPrintTextSaveTimer = setTimeout(() => savePhotoPrintWorkspaceLocal(), 250);
    return;
  }
  if (!e.target.matches("[data-photo-text-prop]")) return;
  const t = getSelectedPhotoPrintText();
  const prop = e.target.dataset.photoTextProp;
  if (!t || !prop) return;
  const value = e.target.value;
  if (["size","opacity","lineHeight","letterSpacing","outlineWidth"].includes(prop)) t[prop] = Number(value); else t[prop] = value;
  const textEl = document.querySelector(`.photo-text-item[data-photo-text-id="${CSS.escape(t.id)}"] .photo-text-content`);
  if (textEl) {
    textEl.style.cssText = renderPhotoTextStyle(t);
    textEl.textContent = t.text || "";
  }
  clearTimeout(state.photoPrintTextSaveTimer);
  state.photoPrintTextSaveTimer = setTimeout(() => savePhotoPrintWorkspaceLocal(), 250);
});

$app.addEventListener("change", async (e) => {
  if (await eventsTool.change(e)) return;
  if (e.target.matches("[data-budget-analytics-filter]")) {
    const field=e.target.dataset.budgetAnalyticsFilter;
    if (["period","school","chart","metric"].includes(field)) {
      state.budgetAnalytics[field]=e.target.value;
      if (field==="period") state.budgetAnalytics.offset=0;
      renderOwnersPanel();
    }
    return;
  }
  if (e.target.matches('[data-campus-school-switch]')) {
    if (!allowedSchoolIds().includes(e.target.value)) return;
    state.selectedSchoolId = e.target.value;
    saveLastSelectedSchool(state.selectedSchoolId);
    state.activeCampusDiscussionId = '';
    renderCampusCaresTool();
    return;
  }

  if (e.target.matches("[data-photo-print-upload]")) { await addPhotoPrintFiles(e.target.files); e.target.value = ""; return; }
  if (e.target.matches("[data-photo-text-prop]")) {
    const t = getSelectedPhotoPrintText();
    const prop = e.target.dataset.photoTextProp;
    if (t && prop) {
      const value = e.target.value;
      if (["size","opacity","lineHeight","letterSpacing","outlineWidth"].includes(prop)) t[prop] = Number(value); else t[prop] = value;
      state.photoPrint.textDefaults = { ...(state.photoPrint.textDefaults || {}), color: t.color, size: t.size, font: t.font, align: t.align, outlineColor: t.outlineColor, outlineWidth: t.outlineWidth };
      await savePhotoPrintWorkspaceLocal();
      renderPhotoPrintTool();
    }
    return;
  }
  if (e.target.matches("[data-education-level]")) {
    const row = e.target.closest("[data-education-row]");
    const isCert = e.target.value === "Certificate";
    const isHighSchool = e.target.value === "High School Diploma";
    row?.querySelector(".education-in")?.classList.toggle("hidden", isCert || isHighSchool);
    row?.querySelector('[name="educationField"]')?.classList.toggle("hidden", isCert || isHighSchool);
    row?.querySelector('[name="educationGradYear"]')?.classList.toggle("hidden", !isHighSchool);
    row?.querySelector('[name="educationCertificate"]')?.classList.toggle("hidden", !isCert);
    refreshEducationCertificateOptions(row?.closest("[data-education-builder]") || document);
    return;
  }
  if (e.target.matches("[data-education-certificate]")) {
    refreshEducationCertificateOptions(e.target.closest("[data-education-builder]") || document);
    return;
  }
  if (e.target.matches("[data-core-schedule-type]")) {
    state.appSettings = { ...(state.appSettings || {}), coreChampionScheduleType: e.target.value };
    renderLeadership();
    return;
  }
  if (e.target.matches("[data-core-eligible]")) { await toggleCoreEligible(e.target.dataset.coreEligible, e.target.checked); return; }
  if (e.target.matches("[data-dev-view-role]")) {
    state.devViewRoleKey = e.target.value;
    state.selectedMoneyApprovalIds = [];
    state.expandedMoneyRequestId = "";
    renderHome();
    return;
  }
  if (e.target.matches("[data-important-dates-import]")) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      await importImportantDatesFromPayload(payload);
      await loadImportantDates();
      renderHome();
      showToast("Important dates import saved.");
    } catch (err) {
      alert(err.message || "That file could not be imported. Please use the converted family calendar JSON file.");
    }
    return;
  }

  if (e.target.matches("[data-weekly-theme-import]")) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const form = e.target.closest("form");
      applyWeeklyThemeImportToForm(form, payload);
      await saveWeeklyThemes(form);
      await loadWeeklyThemes();
      renderHome();
      showToast("Curriculum import saved to Weekly Themes.");
    } catch (err) {
      alert(err.message || "That file could not be imported. Please use the converted curriculum JSON file.");
    }
    return;
  }

  if (e.target.matches("[data-letterland-sprite-sheet]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const originalImage = await readRawImageData(file);
        const dims = await getImageDimensionsFromDataUrl(originalImage);
        const form = e.target.closest("form") || getWeeklyThemesForm();
        setLetterlandSpriteSheetOnForm(form, originalImage);
        if (form?.letterlandSpriteWidth) form.letterlandSpriteWidth.value = String(dims.width || "");
        if (form?.letterlandSpriteHeight) form.letterlandSpriteHeight.value = String(dims.height || "");
        syncLetterlandSpriteSheetToState(form, false);
        refreshLetterlandSpriteSheetStatus(form);
        e.target.value = "";
        showToast("Sprite sheet replaced. Click Preview / adjust cells if needed, then choose images for each week.");
      } catch (err) {
        alert(err.message || "That sprite sheet could not be processed. Please try a smaller image.");
      }
    }
    return;
  }

  if (e.target.matches("[data-letterland-image-week]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedImage = await resizeToolImage(file);
        const week = e.target.dataset.letterlandImageWeek;
        const form = e.target.closest("form");
        const hidden = form?.querySelector(`[name="letterImage_${week}"]`);
        if (hidden) hidden.value = compressedImage;
        const card = e.target.closest(".weekly-theme-card");
        card?.querySelector(".weekly-letter-preview")?.remove();
        card?.insertAdjacentHTML("beforeend", `<img class="weekly-letter-preview" src="${compressedImage}" alt="Letterland week ${week}" />`);
        showToast("Letterland image ready. Click Save Weekly Themes to publish it.");
      } catch (err) {
        alert(err.message || "That image could not be processed. Please try a smaller image.");
      }
    }
    return;
  }

  if (e.target.matches("[data-village-block-bg]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedImage = await resizeToolImage(file);
        const blockId = e.target.dataset.villageBlockBg;
        const form = e.target.closest("form");
        form?.querySelectorAll(`[data-block-bg-data="${blockId}"]`).forEach(hidden => { hidden.value = compressedImage; });
        state.expandedVillageVoiceEditorId = blockId;
        const kind = form?.dataset?.printableKind;
        if (kind) updatePrintableDraftFromForm(kind, form); else updateVillageVoiceDraftFromForm(form);
        renderVillageVoiceTool();
        showToast("Block background image ready. Click Save to publish it.");
      } catch (err) {
        alert(err.message || "That image could not be processed. Please try a smaller image.");
      }
    }
    return;
  }

  if (e.target.matches("[data-village-block-clip]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedImage = await resizeToolImage(file);
        const blockId = e.target.dataset.villageBlockClip;
        const form = e.target.closest("form");
        form?.querySelectorAll(`[data-block-clip-data="${blockId}"]`).forEach(hidden => { hidden.value = compressedImage; });
        state.expandedVillageVoiceEditorId = blockId;
        state.villageVoiceSelectedBlockTab = "content";
        const kind = form?.dataset?.printableKind;
        if (kind) updatePrintableDraftFromForm(kind, form); else updateVillageVoiceDraftFromForm(form);
        renderVillageVoiceTool();
        showToast("Clip art added to block. Click Save to publish it.");
      } catch (err) {
        alert(err.message || "That image could not be processed. Please try a smaller image.");
      }
    }
    return;
  }

  if(e.target.matches("[data-notice-space]")){const x=sharedSpaceRows.find(x=>x.id===e.target.value);if(x)e.target.form.classroom.value=getSchoolNameById(x.schoolId)+" / "+x.path;renderPrintablePreviewOnly("illnessNotice");return;}
  if(e.target.matches("[name=schoolId]")&&e.target.form?.id==="campusCareRequestForm"){const sel=e.target.form.querySelector("[data-shared-campus]");if(sel)sel.innerHTML=`<option value="">Select location / space</option>${sharedSpaceOptions(e.target.value)}`;}
  if (e.target.matches("[data-campus-building]")) {
    const loc = state.campusCareLocations.find(l => l.id === e.target.value);
    const sub = e.target.closest("form")?.querySelector("[data-campus-sublocation]");
    if (sub) sub.innerHTML = (loc?.sublocations || []).map(x => `<option>${escapeHtml(x)}</option>`).join("");
    return;
  }
  if (e.target.matches("[data-campus-status-change]")) { await updateCampusTaskStatus(e.target.dataset.campusStatusChange, e.target.value); return; }

  if (e.target.matches("[data-dev-view-school]")) {
    state.devViewSchoolId = e.target.value;
    adminDataLoadedAt=0; state.curriculumLoadedAt=0;
    state.selectedMoneyApprovalIds = [];
    state.expandedMoneyRequestId = "";
    renderHome();
    return;
  }
  if (e.target.matches("[data-dev-view-position]")) {
    state.devViewPosition = e.target.value;
    state.selectedMoneyApprovalIds = [];
    state.expandedMoneyRequestId = "";
    renderHome();
    return;
  }
  if (e.target.matches('[name="requestSchoolId"]')) {
    document.querySelectorAll("[data-budget-category]").forEach(select => {
      select.innerHTML = renderBudgetCategoryOptions(select.value);
      syncBudgetFromCategory(select);
    });
    return;
  }
  if (e.target.matches("[data-select-money-approval]")) {
    const id = e.target.dataset.selectMoneyApproval;
    const set = new Set(state.selectedMoneyApprovalIds || []);
    e.target.checked ? set.add(id) : set.delete(id);
    state.selectedMoneyApprovalIds = Array.from(set);
    renderMoneyRequestsTool();
    return;
  }
  if (e.target.matches("[data-user-profile-image-input]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const rawImage = await readRawImageData(file);
        const form = e.target.closest("form");
        if (state.modal?.type === "selfProfile") {
          state.modal.user = { ...(state.modal.user || state.session || {}), rawProfileImageData: rawImage, cropZoom: 1.2, cropX: 50, cropY: 50 };
          renderCurrentView();
          showToast("Drag to position your photo, then click Save Changes.");
          return;
        }
        state.modal.user = {
          ...(state.modal.user || { roles: ["teacher"], schoolIds: [] }),
          firstName: form.firstName?.value || state.modal.user?.firstName || "",
          lastName: form.lastName?.value || state.modal.user?.lastName || "",
          usedName: form.usedName?.value || "",
          birthday: form.birthday?.value || state.modal.user?.birthday || "",
          educationList: collectEducationEntries(form),
          earlyEducationStart: form.earlyEducationStart?.value || state.modal.user?.earlyEducationStart || "",
          whyEarlyEducation: form.whyEarlyEducation?.value || state.modal.user?.whyEarlyEducation || "",
          leaderSummary: form.leaderSummary?.value || state.modal.user?.leaderSummary || "",
          pin: form.pin?.value || "",
          teamPosition: form.teamPosition?.value || state.modal.user?.teamPosition || "",
          role: form.role?.value || state.modal.user?.role || "teacher",
          roles: [form.role?.value || state.modal.user?.role || "teacher"],
          schoolIds: getFormSchoolIds(form),
          profileImageData: form.profileImageData?.value || state.modal.user?.profileImageData || "",
          rawProfileImageData: rawImage,
          cropZoom: 1.2,
          cropX: 50,
          cropY: 50
        };
        renderCurrentView();
        showToast("Drag to position your photo, then click Save Changes.");
      } catch (err) {
        alert(err.message || "That image could not be processed. Please try a smaller image.");
      }
    }
    return;
  }
  if (e.target.matches("[data-branding-logo-input]")) {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedImage = await resizeToolImage(file);
        const form = e.target.closest("form");
        const hidden = form?.querySelector('[name="ovaLogoData"]');
        if (hidden) hidden.value = compressedImage;
        state.appSettings = { ...(state.appSettings || {}), ovaLogoData: compressedImage };
        showToast("Logo ready. Click Save Branding to publish it.");
        renderSystemAdmin();
      } catch (err) {
        alert(err.message || "That image could not be processed. Please try a smaller image.");
      }
    }
    return;
  }
  if (e.target.matches("[data-tool-image-input]")) {
    const file = e.target.files?.[0];
    const toolKey = e.target.dataset.toolImageInput;
    if (file && toolKey) {
      try {
        const compressedImage = await resizeToolImage(file);
        toolImageDrafts.set(toolKey, compressedImage);
        const form=e.target.closest("form");if(form){form.querySelector("[data-tool-artwork-preview]").innerHTML=toolArtworkPreview(compressedImage);form.querySelector("[data-tool-artwork-status]").textContent="Image ready. Save Tool Settings to publish.";}
      } catch (err) {
        const status=e.target.closest("form")?.querySelector("[data-tool-artwork-status]");if(status)status.textContent=err.message||"Image could not be processed." ;
      }
    }
    return;
  }
  if (e.target.matches("[data-profile-crop-zoom]")) {
    if (state.modal?.user) state.modal.user.cropZoom = Number(e.target.value);
    updateProfileCropPreview();
    return;
  }
  if (e.target.matches("[data-village-month]")) {
    state.villageVoiceSelectedMonth = e.target.value;
    const form = e.target.closest("form");
    if (form?.theme) form.theme.value = getSeasonTheme(e.target.value);
    renderVillageVoicePreviewOnly();
    return;
  }
  if (e.target.matches("[data-village-live]")) {
    const form = e.target.closest("form");
    const kind = form?.dataset?.printableKind;
    if (e.target.matches("[data-block-function]")) {
      if (kind) updatePrintableDraftFromForm(kind, form); else updateVillageVoiceDraftFromForm(form);
      renderVillageVoiceTool();
    } else {
      if (kind) renderPrintablePreviewOnly(kind); else renderVillageVoicePreviewOnly();
    }
    return;
  }
  if (e.target.matches("[data-printable-live]")) {
    const kind = e.target.closest("form")?.dataset?.printableKind;
    if (kind) renderPrintablePreviewOnly(kind);
    return;
  }
  if (e.target.matches("[data-door-live]")) {
    renderDoorPreviewOnly();
    return;
  }
  if (e.target.matches("[data-teacher-bio-live]")) {
    renderTeacherBioPreviewOnly();
    return;
  }
  if (e.target.matches("[data-printable-live]")) {
    const kind = e.target.closest("form")?.dataset?.printableKind;
    if (kind) renderPrintablePreviewOnly(kind);
    return;
  }
  if (e.target.matches("[data-door-live]")) {
    renderDoorPreviewOnly();
    return;
  }
  if (e.target.matches("[data-budget-category]")) {
    syncBudgetFromCategory(e.target);
    updateMoneyRequestAddButtons();
    return;
  }

  if (e.target.id === "schoolSelect") {
    await withAppLoading("Loading school roster...", async () => {
      state.selectedSchoolId = e.target.value;
      saveLastSelectedSchool(state.selectedSchoolId);
      await loadRoster();
      renderLanding();
    });
  }
});

$app.addEventListener('change', async e=>{
 if(e.target.matches('#campusDiscussionImagesForm input[type="file"]')&&e.target.files?.length){const form=e.target.closest('form');try{showAppLoading('Compressing and attaching photos...');await saveDiscussionImages(form);}catch(err){console.error(err);showToast(err.message||'Photo upload failed.');}finally{hideAppLoading();}}
 if(e.target.matches('#appGalleryUploadForm input[type="file"]')){const label=document.querySelector('[data-gallery-file-count]');if(label)label.textContent=`${e.target.files?.length||0} photo(s) selected`; }
 if(e.target.matches('[data-gallery-report-select]')){const id=e.target.dataset.galleryReportSelect;if(e.target.checked)appGalleryCache.reportIds.add(id);else appGalleryCache.reportIds.delete(id);renderAppCamera();return;}
 if(e.target.matches('[data-gallery-filter]')){appGalleryCache.selectedAlbum=e.target.value;renderAppCamera();}
 if(e.target.matches('[data-gallery-school]')){if(!allowedSchoolIds().includes(e.target.value))return;state.selectedSchoolId=e.target.value;saveLastSelectedSchool(state.selectedSchoolId);await loadAppGallery();appGalleryCache.selectedAlbum='All';renderAppCamera();}
});
// Simple budget builder: buttons update the same editable expression field.
$app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-formula-template], [data-formula-apply]");
  const editor = button?.closest("[data-budget-formula-editor]");
  if (!editor) return;
  event.preventDefault(); event.stopPropagation();
  const field = editor.querySelector('[name="budgetFormula"]');
  if (button.hasAttribute("data-formula-template")) field.value = button.dataset.formulaTemplate;
  else {
    const variable = editor.querySelector('[data-formula-variable]')?.value || "";
    const operator = editor.querySelector('[data-formula-operation]')?.value || "*";
    const amount = Number(editor.querySelector('[data-formula-value]')?.value);
    if (!Number.isFinite(amount) || amount < 0) { showToast("Enter a valid amount."); return; }
    field.value = variable ? `${variable} ${operator} ${amount}` : String(amount);
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
// Formula editor inserts at the caret without submitting the budget form.
$app.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-formula-insert], [data-formula-add-unit], [data-formula-reset]");
  const editor = btn?.closest("[data-budget-formula-editor]");
  if (!editor) return;
  event.preventDefault(); event.stopPropagation();
  const field = editor.querySelector('[name="budgetFormula"]');
  if (btn.hasAttribute("data-formula-reset")) { field.value = "enrollment * 5"; field.dispatchEvent(new Event("input",{bubbles:true})); field.focus(); return; }
  let value = btn.dataset.formulaInsert;
  if (btn.hasAttribute("data-formula-add-unit")) {
    const amount = editor.querySelector("[data-formula-unit]").value.trim();
    if (!amount || !Number.isFinite(Number(amount)) || Number(amount) < 0) { showToast("Enter a valid amount first."); return; }
    value = String(Number(amount));
  }
  const start = field.selectionStart ?? field.value.length, end = field.selectionEnd ?? start;
  field.setRangeText(value, start, end, "end");
  field.dispatchEvent(new Event("input",{bubbles:true})); field.focus();
});
$app.addEventListener("input", (event) => {
  if (!event.target.matches('[data-budget-formula-editor] [name="budgetFormula"]')) return;
  const editor = event.target.closest("[data-budget-formula-editor]");
  const preview = editor.querySelector("[data-formula-preview]");
  const amount = calculateBudgetFormula(event.target.value, 100);
  preview.textContent = amount === null ? "Formula is incomplete or invalid." : `Example with 100 enrolled: ${formatCurrency(amount)}`;
  preview.classList.toggle("vv-formula-invalid", amount === null);
});
$app.addEventListener("click", async (e) => {
  // Village Forms owns its internal controls. Do not interpret its data-tab attributes as System Admin tabs.
  if (e.target.closest("#village-forms-root")) return;
  const coachBtn=e.target.closest('[data-ob-coach]');
  if(coachBtn){try{if(!canUseLeadership(state.session)&&!canUseSystemAdmin(state.session))throw Error('Leadership access required');const target=await readUser(coachBtn.dataset.obCoach);const id=target.onboardingActiveTask;if(!id||!scheduleTasks().some(t=>t.id===id))throw Error('Employee must start a guided activity first');if(!canUseSystemAdmin(state.session)&&!(target.schoolIds||[]).some(x=>(state.session.schoolIds||[]).includes(x)))throw Error('Different school');await obWorkspace.open(scheduleTasks().find(t=>t.id===id),target,true);}catch(err){showToast(err.message);}return;}
  const portalPick = e.target.closest("[data-portal-choice]");
  if (portalPick && !state.session) {
    state.portalChoice = portalPick.dataset.portalChoice;
    state.modal = null;
    renderLanding();
    return;
  }
  if (e.target.closest("[data-portal-back]") && !state.session) {
    state.portalChoice = "choose";
    state.modal = null;
    renderLanding();
    return;
  }
  if(e.target.closest('[data-show-legacy-roster]')){state.showLegacyRoster=!state.showLegacyRoster;renderLanding();return;}
  const loginUid = e.target.closest("[data-login-uid]")?.dataset.loginUid;
  const modalType = e.target.closest("[data-modal]")?.dataset.modal;
  const tab = e.target.closest("[data-tab]")?.dataset.tab;
  const action = e.target.closest("[data-action]")?.dataset.action;
  const resetPin = e.target.closest("[data-reset-pin]")?.dataset.resetPin;
  const resetUserOnboarding = e.target.closest("[data-reset-user-onboarding]")?.dataset.resetUserOnboarding;
  const deleteUid = e.target.closest("[data-delete-user]")?.dataset.deleteUser;
  const deletePositionId = e.target.closest("[data-delete-position]")?.dataset.deletePosition;
  const deleteRoleId = e.target.closest("[data-delete-role]")?.dataset.deleteRole;
  const editSchoolId = e.target.closest("[data-edit-school]")?.dataset.editSchool;
  const editUserId = e.target.closest("[data-edit-user]")?.dataset.editUser;
  const editPositionId = e.target.closest("[data-edit-position]")?.dataset.editPosition;
  const editRoleId = e.target.closest("[data-edit-role]")?.dataset.editRole;
  const editRequestTypeId = e.target.closest("[data-edit-request-type]")?.dataset.editRequestType;
  const deleteRequestTypeId = e.target.closest("[data-delete-request-type]")?.dataset.deleteRequestType;
  const editBudgetCodeId = e.target.closest("[data-edit-budget-code]")?.dataset.editBudgetCode;
  const deleteBudgetCodeId = e.target.closest("[data-delete-budget-code]")?.dataset.deleteBudgetCode;
  const deleteImportantDateId = e.target.closest("[data-delete-important-date]")?.dataset.deleteImportantDate;
  const editImportantDateId = e.target.closest("[data-edit-important-date]")?.dataset.editImportantDate;
  const cancelImportantDateEdit = e.target.closest("[data-cancel-important-date-edit]");
  const deleteCertificateId = e.target.closest("[data-delete-certificate]")?.dataset.deleteCertificate;
  const printableTab = e.target.closest("[data-printable-tab]")?.dataset.printableTab;
  const clearBrandingLogo = e.target.closest("[data-clear-branding-logo]");
  if(e.target.closest("[data-ob-profile-review]")){state.obReviewProfile=true;state.onboardingStep=0;renderOnboardingPage();return;}
  const obDay=e.target.closest("[data-ob-day]")?.dataset.obDay;if(obDay){state.onboardingDay=Number(obDay);renderScheduleOnboarding();return;}
  const obTask=e.target.closest("[data-ob-task]")?.dataset.obTask;if(obTask){try{await obWorkspace.open(scheduleTasks().find(t=>t.id===obTask),state.session);}catch(err){showToast(err.message);}return;}
  if(e.target.closest("[data-prototype-print]")){printPrototypeOnboarding();return;}
  const onboardingPrev = e.target.closest("[data-onboarding-prev]");
  const onboardingGoStep = e.target.closest("[data-onboarding-go-step]")?.dataset.onboardingGoStep;
  const leaderCheckbox = e.target.closest("[data-new-user-leader-checkbox]");
  if (leaderCheckbox) {
    const form = leaderCheckbox.closest("form");
    const box = form?.querySelector("[data-new-user-leader-password]");
    if (box) box.hidden = !leaderCheckbox.checked;
    return;
  }
  if (e.target.closest("[data-photo-print-open-upload]")) { document.querySelector("[data-photo-print-upload]")?.click(); return; }
  if (e.target.closest("[data-photo-zoom-reset]")) { setPhotoPrintZoom(1); return; }
  if (onboardingPrev) { state.onboardingStep = Math.max(0, Number(state.onboardingStep || 0) - 1); renderOnboardingPage(); return; }
  if (onboardingGoStep !== undefined) { state.onboardingStep = Math.max(0, Math.min(Number(onboardingGoStep || 0), 4)); renderOnboardingPage(); return; }
  if (modalType === "forcePinChange") { state.modal = { type: "forcePinChange" }; renderCurrentView(); return; }
  if (printableTab) {
    state.printableTab = printableTab;
    renderVillageVoiceTool();
    return;
  }

  if (await spacesTool.click(e)) return;
  if (await musicTool.click(e)) return;
  if (await notesTool.click(e)) return;
  if (await linksTool.click(e)) return;
  if (e.target.closest('[data-weather-refresh]')) { await refreshWeatherNow(); return; }
  if (e.target.closest('[data-weather-save]')) { await saveWeatherCode(); return; }
  if (e.target.closest('[data-weather-save-location]')) { await saveWeatherLocation(); return; }
  if (e.target.closest('[data-weather-school]')) { weatherSelectedSchool=e.target.closest('[data-weather-school]').dataset.weatherSchool; watchWeatherDocument(); renderWeatherWatch(); return; }
    if (await eventsTool.click(e)) return;
  if (await handleCurriculumClick(e)) return;
  const leadershipTab = e.target.closest("[data-leadership-tab]")?.dataset.leadershipTab;
  const analyticsStep = e.target.closest("[data-budget-analytics-step]");
  if (analyticsStep) { state.budgetAnalytics.offset=Math.min(0,state.budgetAnalytics.offset+Number(analyticsStep.dataset.budgetAnalyticsStep)); renderOwnersPanel(); return; }
  if (e.target.closest("[data-budget-analytics-reset]")) { state.budgetAnalytics.offset=0; renderOwnersPanel(); return; }
  const ownerTab = e.target.closest("[data-owner-tab]")?.dataset.ownerTab;
  const toolId = e.target.closest("[data-tool]")?.dataset.tool;
  const moneyQueueTab = e.target.closest("[data-money-queue-tab]")?.dataset.moneyQueueTab;
  const dosoApproveMoneyRequestId = e.target.closest("[data-doso-approve-money-request]")?.dataset.dosoApproveMoneyRequest;
  const ownerApproveMoneyRequestId = e.target.closest("[data-owner-approve-money-request]")?.dataset.ownerApproveMoneyRequest;
  const bulkMoneyApprove = e.target.closest("[data-bulk-money-approve]")?.dataset.bulkMoneyApprove;
  const denyMoneyRequestId = e.target.closest("[data-deny-money-request]")?.dataset.denyMoneyRequest;
  const denyStage = e.target.closest("[data-deny-stage]")?.dataset.denyStage;
  const editDeniedMoneyRequestId = e.target.closest("[data-edit-denied-money-request]")?.dataset.editDeniedMoneyRequest;
  const bookmarkToolId = e.target.closest("[data-bookmark-tool]")?.dataset.bookmarkTool;
  const hideToolId = e.target.closest("[data-hide-tool]")?.dataset.hideTool;
  const restoreToolId = e.target.closest("[data-restore-tool]")?.dataset.restoreTool;
  const addShortcutId = e.target.closest("[data-add-shortcut]")?.dataset.addShortcut;
  const openShortcutId = e.target.closest("[data-open-shortcut]")?.dataset.openShortcut;
  const editShortcutId = e.target.closest("[data-edit-shortcut]")?.dataset.editShortcut;
  if (addShortcutId) { showToast("Open a tool and star a tab to create a shortcut."); return; }
  if (openShortcutId) {
    const shortcut=(getToolPrefs().shortcuts||[]).find(s=>s.id===openShortcutId);
    if(!shortcut?.tabId)return;
    if(!getAvailableTools(state.session).some(t=>t.id===shortcut.toolId))return;
    if(shortcut.toolId==="campusCares"){
      await refreshCampusCaresData();
      state.campusCaresTab=shortcut.tabId;
      renderCampusCaresTool();
    } else {
      if(shortcut.toolId==="moneyRequests") await refreshMoneyRequestsData();
      if(shortcut.toolId==="villageVoice") await refreshPrintablesData();
      if(shortcut.toolId==="coreChampion") await Promise.all([loadAllUsers(),loadCoreChampionRounds()]);
      if(shortcut.toolId==="curriculum") await openCurriculum();
      state.currentView=shortcut.toolId;
      if(shortcut.toolId==="music")await musicTool.open();else if(shortcut.toolId==="huddle")await huddle.open();else if(shortcut.toolId==="villageForms")await villageForms.open();else renderCurrentView();
      const tab=[...document.querySelectorAll(FAVORITE_TAB_SELECTOR)].find(b=>favoriteTabKey(b)===shortcut.tabId);
      tab?.click();
    }
    return;
  }
  const tabShortcut=e.target.closest("[data-tab-shortcut]");
  if(tabShortcut){
    if(!favoriteMode)return;
    addTabShortcut(tabShortcut.dataset.tabShortcut,tabShortcut.dataset.tabShortcutId,tabShortcut.dataset.tabShortcutLabel);
    const saved=isTabShortcutSaved(tabShortcut.dataset.tabShortcut,tabShortcut.dataset.tabShortcutId);tabShortcut.textContent=saved?"★":"☆";tabShortcut.title=saved?"Remove home shortcut":"Add home shortcut";tabShortcut.setAttribute("aria-pressed",String(saved));tabShortcut.classList.toggle("is-saved",saved);
    return;
  }
  if (e.target.closest('[data-create-shortcut-folder]')){shortcutUi={...shortcutUi,menu:null,moving:null,rename:'folder-new',draft:''};const bar=document.querySelector('.vv-shortcut-heading');if(bar&&!bar.querySelector('[data-new-folder-name]'))bar.insertAdjacentHTML('beforeend',`<span class="vv-shortcut-folder-create"><input data-new-folder-name placeholder="Folder name" maxlength="60" aria-label="New folder name"><button type="button" data-save-new-folder title="Create folder">✓</button><button type="button" data-cancel-new-folder title="Cancel">×</button></span>`);bar?.querySelector('[data-new-folder-name]')?.focus();return;}
  if(e.target.closest('[data-cancel-new-folder]')){document.querySelector('.vv-shortcut-folder-create')?.remove();shortcutUi.rename=null;return;}
  if(e.target.closest('[data-save-new-folder]')){const name=document.querySelector('[data-new-folder-name]')?.value.trim();if(name){const prefs=getToolPrefs();prefs.shortcutFolders=prefs.shortcutFolders||[];prefs.shortcutFolders.push({id:crypto.randomUUID(),name:name.slice(0,60)});saveToolPrefs(prefs);shortcutUi.rename=null;updateShortcutBar();}return;}
  if(editShortcutId){shortcutUi.menu=shortcutUi.menu===editShortcutId?null:editShortcutId;shortcutUi.moving=null;updateShortcutBar();return;}
  const shortcutActionButton=e.target.closest('[data-shortcut-action]');if(shortcutActionButton){const id=shortcutActionButton.dataset.shortcutId;const prefs=getToolPrefs();const item=(prefs.shortcuts||[]).find(x=>x.id===id);if(!item)return;shortcutUi.menu=null;
    if(shortcutActionButton.dataset.shortcutAction==='rename'){shortcutUi.rename=id;shortcutUi.draft=item.label;updateShortcutBar();document.querySelector('[data-shortcut-rename-input]')?.focus();}
    if(shortcutActionButton.dataset.shortcutAction==='move'){shortcutUi.moving=id;updateShortcutBar();}
    if(shortcutActionButton.dataset.shortcutAction==='remove'){prefs.shortcuts=prefs.shortcuts.filter(x=>x.id!==id);saveToolPrefs(prefs);shortcutUi.moving=null;updateShortcutBar();showToast('Shortcut removed.');}return;}
  const renameAction=e.target.closest('[data-shortcut-rename-action]');if(renameAction){const id=renameAction.dataset.shortcutRenameAction;const item=(getToolPrefs().shortcuts||[]).find(x=>x.id===id);if(item&&shortcutUi.draft.trim()&&shortcutUi.draft.trim()!==item.label){renameShortcut(id,shortcutUi.draft);showToast('Shortcut renamed.');}shortcutUi.rename=null;updateShortcutBar();return;}
  const moveTo=e.target.closest('[data-shortcut-move-to]');if(moveTo){moveShortcut(moveTo.dataset.shortcutId,moveTo.dataset.shortcutMoveTo);shortcutUi.moving=null;updateShortcutBar();showToast('Shortcut moved.');return;}
  if(e.target.closest('[data-shortcut-move-cancel]')){shortcutUi.moving=null;updateShortcutBar();return;}
  if(shortcutUi.menu&&!e.target.closest('.vv-shortcut-menu')){shortcutUi.menu=null;updateShortcutBar();}
  const saveToolConfigKey = e.target.closest("[data-save-tool-config]")?.dataset.saveToolConfig;
  const nukeMoneyRequests = e.target.closest("[data-nuke-money-requests]");
  const nukeCampusCareRequests = e.target.closest("[data-nuke-campus-care-requests]");
  const clearDevPreview = e.target.closest("[data-clear-dev-preview]");
  const openSelfProfile = e.target.closest("[data-open-self-profile]");
  const permissionToolToggle = e.target.closest("[data-permission-tool-toggle]")?.dataset.permissionToolToggle;
  const addPermissionRole = e.target.closest("[data-add-permission-role]")?.dataset.addPermissionRole;
  const removePermissionRole = e.target.closest("[data-remove-permission-role]")?.dataset.removePermissionRole;
  const addPermissionPosition = e.target.closest("[data-add-permission-position]")?.dataset.addPermissionPosition;
  const removePermissionPosition = e.target.closest("[data-remove-permission-position]")?.dataset.removePermissionPosition;

  if (e.target.closest("[data-finish-onboarding]")) { await withAppLoading("Finishing onboarding...", completeOnboardingIfReady); return; }
  const onboardingProfileBtn = e.target.closest("[data-open-onboarding-profile]");
  if (onboardingProfileBtn) { state.modal = null; renderProfileHome(); return; }
  const copyShareLink = e.target.closest("[data-copy-share-link]")?.dataset.copyShareLink;
  if (copyShareLink) { try { await navigator.clipboard.writeText(copyShareLink); showToast("Link copied."); } catch (err) { showToast("Copy failed. Select and copy the link manually."); } renderLeadership(); return; }
  const publicPositionSummary = e.target.closest("[data-public-position-card] > summary");
  if (publicPositionSummary) {
    const card = publicPositionSummary.closest("[data-public-position-card]");
    document.querySelectorAll("[data-public-position-card][open]").forEach(other => { if (other !== card) other.removeAttribute("open"); });
  }
  const publicPersonId = e.target.closest("[data-public-person]")?.dataset.publicPerson;
  if (publicPersonId) {
    const u = (state.publicShareUsers || []).find(x => x.uid === publicPersonId);
    if (u) { state.modal = { type: "publicWhatILike", user: u }; renderCurrentView(); }
    return;
  }
  const addLikeRowKey = e.target.closest("[data-add-like-row]")?.dataset.addLikeRow;
  if (addLikeRowKey) {
    const wrap = e.target.closest(`[data-like-rows="${addLikeRowKey}"]`);
    const input = wrap?.querySelector(`[name="like_${addLikeRowKey}"]`);
    const value = String(input?.value || "").trim();
    if (wrap && input && value) {
      const list = wrap.querySelector(`[data-like-chip-list="${addLikeRowKey}"]`);
      list?.querySelector(".like-empty-hint")?.remove();
      list?.classList.remove("is-empty");
      const existing = Array.from(list?.querySelectorAll(`[data-like-chip-value="${addLikeRowKey}"]`) || []).map(x => String(x.value || "").toLowerCase());
      if (!existing.includes(value.toLowerCase())) list?.insertAdjacentHTML("beforeend", renderLikeChip(addLikeRowKey, value));
      input.value = "";
      wrap.querySelector("[data-add-like-row]")?.classList.add("hidden");
      input.focus();
    }
    return;
  }
  if (e.target.closest("[data-remove-like-chip]")) {
    const list = e.target.closest("[data-like-chip-list]");
    e.target.closest("[data-like-chip]")?.remove();
    if (list && !list.querySelector("[data-like-chip]")) {
      list.classList.add("is-empty");
      list.innerHTML = `<span class="like-empty-hint">No items yet.</span>`;
    }
    return;
  }
  if (e.target.closest("[data-remove-like-row]")) {
    e.target.closest("[data-like-row]")?.remove();
    return;
  }
  if (openSelfProfile) { renderProfileHome(); return; }
  const selfProfileEditorBtn = e.target.closest("[data-open-self-profile-editor]");
  if (selfProfileEditorBtn) {
    state.modal = { type: "selfProfile", section: selfProfileEditorBtn.dataset.profileSection || "details", user: { ...state.session } };
    renderCurrentView();
    return;
  }


  const duplicateChoice = e.target.closest("[data-photo-duplicate-choice]")?.dataset.photoDuplicateChoice;
  if (duplicateChoice) {
    if (duplicateChoice === "cancel") { state.photoPrint.duplicatePrompt = null; renderPhotoPrintTool(); return; }
    await duplicatePhotoPrintSelectionSmart(duplicateChoice === "fill" ? "fill" : "once");
    return;
  }
  const photoOrientation = e.target.closest("[data-photo-orientation]")?.dataset.photoOrientation;
  if (photoOrientation) { state.photoPrint.orientation = photoOrientation === "landscape" ? "landscape" : "portrait"; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }
  const photoGuideStep = e.target.closest("[data-photo-guide-step]")?.dataset.photoGuideStep;
  if (photoGuideStep) { const [kind, rawStep] = photoGuideStep.split(":"); const key = kind === "cols" ? "guideCols" : "guideRows"; state.photoPrint[key] = Math.max(1, Math.min(8, Number(state.photoPrint[key] || 1) + Number(rawStep || 0))); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }
  if (e.target.closest("[data-photo-snap-toggle]")) { state.photoPrint.snapGuides = state.photoPrint.snapGuides === false; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }
  if (e.target.closest("[data-photo-add-text]")) { pushPhotoPrintHistory(); addPhotoPrintTextBox(); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }

  const photoSelect = e.target.closest("[data-photo-select]")?.dataset.photoSelect;
  if (photoSelect) { setPhotoPrintSelection(e.ctrlKey || e.metaKey ? (getPhotoPrintSelectedIds().includes(photoSelect) ? getPhotoPrintSelectedIds().filter(id => id !== photoSelect) : [...getPhotoPrintSelectedIds(), photoSelect]) : [photoSelect], photoSelect); state.photoPrint.cropMode = false; renderPhotoPrintTool(); return; }
  if (e.target.closest("[data-photo-print-print]")) { printPhotoPrintPage(); return; }
  if (e.target.closest("[data-photo-print-clear]")) { if (confirm("Clear all photos from this local page?")) { state.photoPrint = { ...defaultPhotoPrintState(), loaded: true }; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-duplicate-selected]")) { openPhotoPrintDuplicatePrompt(); return; }
  const photoLayer = e.target.closest("[data-photo-layer]")?.dataset.photoLayer;
  if (photoLayer) { const id = state.photoPrint.selectedId; if (id) { movePhotoPrintAnyLayer(id, photoLayer); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  const photoReset = e.target.closest("[data-photo-reset]")?.dataset.photoReset;
  if (photoReset) { const item = getSelectedPhotoPrintItem(); if (item) { if (photoReset === "crop") { item.cropL = 0; item.cropT = 0; item.cropR = 0; item.cropB = 0; } if (photoReset === "rotation") item.rotate = 0; if (photoReset === "size") { const b = getPhotoPrintBaseDims(item); item.w = b.w; item.h = b.h; } await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  const photoFit = e.target.closest("[data-photo-fit]")?.dataset.photoFit;
  if (photoFit) { if (fitPhotoPrintSelectedToGuide(photoFit)) { await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-crop-toggle]")) {
    const item = getSelectedPhotoPrintItem();
    if (state.photoPrint.cropMode && item) {
      const b = getPhotoPrintCropBounds(item);
      item.x = (item.x || 0) + (item.w || 1) * b.l / 100;
      item.y = (item.y || 0) + (item.h || 1) * b.t / 100;
      item.w = Math.max(30, (item.w || 1) * b.visibleW / 100);
      item.h = Math.max(30, (item.h || 1) * b.visibleH / 100);
    }
    state.photoPrint.cropMode = !state.photoPrint.cropMode;
    await savePhotoPrintWorkspaceLocal();
    renderPhotoPrintTool();
    return;
  }
  if (e.target.closest("[data-photo-delete]")) { deletePhotoPrintSelection(); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }
  if (e.target.closest("[data-photo-duplicate]")) { openPhotoPrintDuplicatePrompt(); return; }

  const textPropEl = e.target.closest("[data-photo-text-prop]");
  const textProp = textPropEl?.dataset.photoTextProp;
  if (textProp && textPropEl.tagName === "BUTTON") {
    const t = getSelectedPhotoPrintText();
    if (t) {
      pushPhotoPrintHistory();
      const value = textPropEl.value || textPropEl.getAttribute("value") || "";
      if (["size","opacity","lineHeight","letterSpacing","outlineWidth"].includes(textProp)) t[textProp] = Number(value);
      else t[textProp] = value;
      state.photoPrint.textDefaults = { ...(state.photoPrint.textDefaults || {}), color: t.color, size: t.size, font: t.font, align: t.align, outlineColor: t.outlineColor, outlineWidth: t.outlineWidth };
      await savePhotoPrintWorkspaceLocal();
      renderPhotoPrintTool();
    }
    return;
  }
  const textToggle = e.target.closest("[data-photo-text-toggle]")?.dataset.photoTextToggle;
  if (textToggle) { const t = getSelectedPhotoPrintText(); if (t) { pushPhotoPrintHistory(); t[textToggle] = !t[textToggle]; autoSizePhotoTextBox(t); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-text-clear-bg]")) { const t = getSelectedPhotoPrintText(); if (t) { pushPhotoPrintHistory(); t.background = "transparent"; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  const textLayer = e.target.closest("[data-photo-text-layer]")?.dataset.photoTextLayer;
  if (textLayer) { const id = state.photoPrint.selectedId; if (id) { movePhotoPrintAnyLayer(id, textLayer); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-text-delete]")) { deletePhotoPrintSelection(); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); return; }
  if (e.target.closest("[data-photo-text-duplicate]")) { openPhotoPrintDuplicatePrompt(); return; }
  const chromaContextId = e.target.closest("[data-photo-context-chroma]")?.dataset.photoContextChroma;
  if (chromaContextId) { const item = (state.photoPrint.photos || []).find(p => p.id === chromaContextId); if (item) { setPhotoPrintSelection([item.id], item.id); state.photoPrint.contextMenu = null; await applyPhotoChromaKey(item, item.chromaKeyColor || "#00ff00", item.chromaKeyTolerance || 70); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  const removeFilterId = e.target.closest("[data-photo-context-remove-filter]")?.dataset.photoContextRemoveFilter;
  if (removeFilterId) { const item = (state.photoPrint.photos || []).find(p => p.id === removeFilterId); if (item?.originalSrc) { item.src = item.originalSrc; delete item.originalSrc; delete item.chromaKeyColor; delete item.chromaKeyTolerance; setPhotoPrintSelection([item.id], item.id); state.photoPrint.contextMenu = null; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-apply-chroma]")) { const item = getSelectedPhotoPrintItem(); if (item) { const color = document.querySelector("[data-photo-filter-color]")?.value || item.chromaKeyColor || "#00ff00"; const tolerance = Number(document.querySelector("[data-photo-filter-tolerance]")?.value || item.chromaKeyTolerance || 70); await applyPhotoChromaKey(item, color, tolerance); await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }
  if (e.target.closest("[data-photo-reset-filter]")) { const item = getSelectedPhotoPrintItem(); if (item?.originalSrc) { item.src = item.originalSrc; delete item.originalSrc; delete item.chromaKeyColor; delete item.chromaKeyTolerance; await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); } return; }

  if (clearDevPreview) { await withAppLoading("Updating view...", async () => { state.devViewRoleKey = ""; state.devViewPosition = ""; state.devViewSchoolId = ""; renderHome(); }); return; }
  if (editImportantDateId) { state.editingImportantDateId = editImportantDateId; renderLeadership(); return; }
  if (cancelImportantDateEdit) { state.editingImportantDateId = ""; renderLeadership(); return; }
  if (deleteImportantDateId) { await withAppLoading("Deleting date...", async () => { await deleteImportantDate(deleteImportantDateId); await loadImportantDates(); adminDataLoadedAt=0; renderLeadership(); }); return; }
  if (deleteCertificateId) { await withAppLoading("Deleting certificate...", async () => { await deleteCertificate(deleteCertificateId); await loadCertificates(); adminDataLoadedAt=0; renderLeadership(); }); return; }
  if (e.target.closest("[data-add-education-row]")) { const builder = e.target.closest("[data-education-builder]"); const wrap = builder?.querySelector("[data-education-rows]"); if (wrap) { wrap.insertAdjacentHTML("beforeend", renderEducationRow({})); refreshEducationCertificateOptions(builder); } return; }
  if (e.target.closest("[data-remove-education-row]")) { const builder = e.target.closest("[data-education-builder]"); const rows = builder?.querySelector("[data-education-rows]"); e.target.closest("[data-education-row]")?.remove(); if (rows && !rows.querySelector("[data-education-row]")) rows.insertAdjacentHTML("beforeend", renderEducationRow({})); refreshEducationCertificateOptions(builder || document); return; }
  if (e.target.closest("[data-add-village-block]")) { addVillageVoiceBlock(); return; }
  if (e.target.closest("[data-reset-village-voice]")) { resetVillageVoiceDraft(); return; }
  if (e.target.closest("[data-export-village-pdf]")) { exportVillageVoicePdf(); return; }
  const addPrintableKind = e.target.closest("[data-add-printable-block]")?.dataset.addPrintableBlock;
  if (addPrintableKind) { addPrintableBlock(addPrintableKind); return; }
  const exportPrintableKind = e.target.closest("[data-export-printable-pdf]")?.dataset.exportPrintablePdf;
  if (exportPrintableKind) { exportPrintablePdf(exportPrintableKind); return; }
  if (e.target.closest("[data-export-door-pdf]")) { exportDoorPdf(); return; }
  if(e.target.closest("[data-copy-illness-email]")){const form=document.getElementById("illnessNoticeForm");const d=updatePrintableDraftFromForm("illnessNotice",form);const text=[d.title,"Location: "+(d.classroom||"Not specified"),"Date: "+d.noticeDate,...normalizePrintableLayout(d,"illnessNotice").flat().map(id=>{const b=getPrintableBlock(d,"illnessNotice",id);return [b.title,b.content].filter(Boolean).join("\n")}),d.footer].filter(Boolean).join("\n\n");try{await navigator.clipboard.writeText(text);showToast("Email text copied")}catch{prompt("Copy email text",text)}return;}
  if (e.target.closest("[data-save-illness-template]")) { await saveIllnessTemplate(); return; }
  const illnessTemplateId = e.target.closest("[data-load-illness-template]")?.dataset.loadIllnessTemplate;
  if (illnessTemplateId) { loadIllnessTemplate(illnessTemplateId); return; }
  if (nukeMoneyRequests) { await withAppLoading("Opening confirmation...", async () => { state.modal = { type: "nukeMoneyRequests", error: "" }; renderSystemAdmin(); }); return; }
  if (nukeCampusCareRequests) { await withAppLoading("Opening confirmation...", async () => { state.modal = { type: "nukeCampusCareRequests", error: "" }; renderSystemAdmin(); }); return; }

  const collapseVoiceBlock = e.target.closest("[data-voice-collapse]")?.dataset.voiceCollapse;
  if (collapseVoiceBlock) {
    const block = e.target.closest(".voice-edit-block");
    block?.classList.toggle("collapsed");
    e.target.textContent = block?.classList.contains("collapsed") ? "Expand" : "Collapse";
    return;
  }

  if (e.target.closest("[data-show-password]")) {
    const wrap = e.target.closest(".password-input-wrap");
    const input = wrap?.querySelector("input");
    if (input) {
      input.type = input.type === "password" ? "text" : "password";
      e.target.classList.toggle("active", input.type === "text");
      e.target.setAttribute("aria-label", input.type === "text" ? "Hide password" : "Show password");
    }
    return;
  }
  if(e.target.closest("[data-open-hidden-tools]")){openHiddenToolsDialog();return;}
  if(e.target.closest("[data-favorite-mode]")){setFavoriteMode(!favoriteMode);return;}
  if (e.target.closest("[data-toggle-theme]")) { await withAppLoading("Switching theme...", async () => { toggleThemePreference(); renderCurrentView(); }); return; }
  if(e.target.closest("[data-copy-pilot-invite]")&&state.modal?.type==="pilotInviteResult"){try{const m=state.modal;await navigator.clipboard.writeText(`Sign-in: ${m.link}\nEmployee ID: ${m.employeeId}\nTemporary code: ${m.code}`);showToast("Invitation copied.");}catch{showToast("Select and copy the fields manually.");}return;}
  if(e.target.closest("[data-retry-inbox]")){await watchNotifications();syncNotificationRows();return;}
  if (e.target.closest("[data-toggle-notifications]")) { state.notificationsOpen = !state.notificationsOpen; renderCurrentView(); return; }
  if (e.target.closest("[data-clear-notifications]")) { await withAppLoading("Clearing notifications...", async () => { await Promise.all(state.notifications.filter(rolloutNotificationVisible).map(n=>setNotificationRead(n,true))); state.notificationsOpen = false; await loadNotifications(); renderCurrentView(); }); return; }
  const openNotificationId = e.target.closest("[data-open-notification]")?.dataset.openNotification;
  if (openNotificationId) {
    const target=state.notifications.find(n=>n.id===openNotificationId);
    if(!rolloutNotificationVisible(target)){showToast("This tool is currently hidden.");return;}
    await setNotificationRead(target);
    const n=target;
    state.notificationsOpen = false;
    await loadNotifications();
    if (n?.toolKey === "moneyRequests") { await refreshMoneyRequestsData();const req=state.moneyRequests.find(r=>r.id===n.requestId);state.moneyRequestsTab=getNotificationTargetTab(n);
      if(req){const stage=moneyStage(req.status),permission=moneyPermission(stage);state.expandedMoneyRequestId=req.id;
        if(n.targetTab==="receipts"&&stage==="finalApproved")state.activeReceiptRequestId=req.id;
        else if(req.submittedByUid===state.session.uid&&hasToolPermission(state.session,"moneyRequests","submit"))state.moneyRequestsTab="myRequests";
        else if(permission&&hasToolPermission(state.session,"moneyRequests",permission))state.moneyRequestsTab=stage==="finalApproved"?"receipts":stage;
        else if(stage==="finalApproved"&&hasToolPermission(state.session,"moneyRequests","processApproved"))state.moneyRequestsTab="finalApproved";
      }renderMoneyRequestsTool();}
    else if(n?.toolKey==="villageForms"){ state.currentView="villageForms"; await villageForms.open(); }
    else if(n?.toolKey==="huddle"){ state.currentView="huddle"; await huddle.open(); }
    else if(n?.toolKey==="links"){ state.currentView="links"; linksTool.openReceived(n); }
    else if(n?.tool==="campusCares" || n?.toolKey==="campusCares"){ await refreshCampusCaresData(); state.campusCaresTab=n.targetTab||"submitted";renderCampusCaresTool(); }
    else renderCurrentView();
    return;
  }
  const removeToolImage=e.target.closest("[data-remove-tool-image]");
  if(removeToolImage){if(!hasFullDevAccess(state.session))return;const key=removeToolImage.dataset.removeToolImage,form=removeToolImage.closest("form");toolImageDrafts.set(key,"");form.querySelector("[data-tool-artwork-preview]").innerHTML=toolArtworkPreview("");form.querySelector("[data-tool-artwork-status]").textContent="Image removed. Save Tool Settings to publish.";return;}
  const saveAccess=e.target.closest("[data-save-tool-access]"),resetAccess=e.target.closest("[data-reset-tool-access]");
  if(saveAccess||resetAccess){try{await saveToolAccess(saveAccess?.dataset.saveToolAccess||resetAccess.dataset.resetToolAccess,!!resetAccess);}catch(err){showToast(err.message||"Role access could not be saved.");}return;}
  if(e.target.closest("[data-seed-tool-settings]")){if(!appToolsReady)await loadAppTools({retry:true});await initializeMissingToolSettings();renderCurrentView();return;}
  if (saveToolConfigKey) { await withAppLoading("Saving tool settings...", async () => { await saveToolConfig(saveToolConfigKey); renderSystemAdmin(); }); return; }
  if (e.target.closest("[data-campus-open-menu]")) { e.target.closest(".home-tool-wrap")?.classList.toggle("menu-open"); return; }
  const campusOpenMode = e.target.closest("[data-campus-open-mode]")?.dataset.campusOpenMode;
  if (campusOpenMode) { setCampusCaresOpenPreference(campusOpenMode); renderHome(); showToast("Campus Cares opening preference saved."); return; }
  if (bookmarkToolId) { await withAppLoading("Updating bookmarks...", async () => { const prefs=getToolPrefs(); prefs.bookmarks = prefs.bookmarks || []; prefs.bookmarks = prefs.bookmarks.includes(bookmarkToolId) ? prefs.bookmarks.filter(id=>id!==bookmarkToolId) : [...prefs.bookmarks, bookmarkToolId]; saveToolPrefs(prefs); renderHome(); }); return; }
  if (hideToolId && hasFullDevAccess(state.session)) return;
  if (hideToolId) { await withAppLoading("Hiding tool...", async () => { const prefs=getToolPrefs(); prefs.hidden = Array.from(new Set([...(prefs.hidden || []), hideToolId])); prefs.bookmarks=(prefs.bookmarks||[]).filter(id=>id!==hideToolId); saveToolPrefs(prefs); renderHome(); }); return; }
  if (restoreToolId) { await withAppLoading("Restoring tool...", async () => { const prefs=getToolPrefs(); prefs.hidden=(prefs.hidden||[]).filter(id=>id!==restoreToolId); saveToolPrefs(prefs); renderHome(); }); return; }

  if(e.target.closest("[data-retry-tool-config]")) { await loadAppTools({retry:true});if(state.currentView==="home")renderHome();return; }
  const toggleToolActive = e.target.closest("[data-toggle-tool-active]")?.dataset.toggleToolActive;
  if (toggleToolActive) {
    const button=e.target.closest("[data-toggle-tool-active]");
    if(!hasFullDevAccess(state.session)){showToast("Only a system administrator can change rollout visibility.");return;}
    button.disabled=true;
    try{await toggleToolRollout(toggleToolActive);}catch(err){console.warn("Tool rollout update failed",err);showToast("Could not change visibility: "+(err.message||err));}
    finally{button.disabled=false;}
    return;
  }
  if (permissionToolToggle) {
    state.expandedPermissionToolKey = permissionToolToggle;
    renderSystemAdmin();
    return;
  }

  if (addPermissionRole) {
    const [toolKey, permissionKey] = addPermissionRole.split("__");
    const roleId = $app.querySelector(`[data-role-select="${addPermissionRole}"]`)?.value;
    const role = state.roles.find(r => r.id === roleId);
    if (role) {
      role.permissions = role.permissions || {};
      role.permissions[toolKey] = role.permissions[toolKey] || {};
      role.permissions[toolKey][permissionKey] = { enabled: true, positions: ["__any__"] };
      renderSystemAdmin();
    }
    return;
  }

  if (removePermissionRole) {
    const { toolKey, permissionKey, roleId } = parsePermissionToken(removePermissionRole);
    const role = state.roles.find(r => r.id === roleId);
    if (role?.permissions?.[toolKey]?.[permissionKey]) {
      role.permissions[toolKey][permissionKey] = { enabled: false, positions: ["__any__"] };
      renderSystemAdmin();
    }
    return;
  }

  if (addPermissionPosition) {
    const { toolKey, permissionKey, roleId } = parsePermissionToken(addPermissionPosition);
    const select = $app.querySelector(`[data-position-select="${addPermissionPosition.replace('position', 'positionSelect')}"]`);
    const value = select?.value;
    const role = state.roles.find(r => r.id === roleId);
    if (role && value) {
      role.permissions = role.permissions || {};
      role.permissions[toolKey] = role.permissions[toolKey] || {};
      const current = role.permissions[toolKey][permissionKey] || { enabled: true, positions: ["__any__"] };
      let nextPositions = current.positions || ["__any__"];
      nextPositions = value === "__any__" ? ["__any__"] : nextPositions.filter(p => p !== "__any__");
      if (value !== "__any__" && !nextPositions.includes(value)) nextPositions.push(value);
      role.permissions[toolKey][permissionKey] = { enabled: true, positions: nextPositions.length ? nextPositions : ["__any__"] };
      renderSystemAdmin();
    }
    return;
  }

  if (removePermissionPosition) {
    const { toolKey, permissionKey, roleId, value } = parsePermissionToken(removePermissionPosition);
    const role = state.roles.find(r => r.id === roleId);
    const current = role?.permissions?.[toolKey]?.[permissionKey];
    if (current) {
      const nextPositions = (current.positions || []).filter(p => p !== value);
      role.permissions[toolKey][permissionKey] = { enabled: true, positions: nextPositions.length ? nextPositions : ["__any__"] };
      renderSystemAdmin();
    }
    return;
  }

  if (moneyQueueTab) {
    await withAppLoading("Opening tab...", async () => {
      state.selectedMoneyApprovalIds=[];
      if(moneyQueueTab!=="submit")await loadMoneyRequests();
      state.moneyRequestsTab = moneyQueueTab;
      state.expandedMoneyRequestId = "";
      renderMoneyRequestsTool();
    });
    return;
  }

  const campusTab = e.target.closest("[data-campus-tab]")?.dataset.campusTab;
  if (campusTab) { state.campusCaresTab = campusTab; renderCampusCaresTool(); return; }
  if (e.target.closest("[data-open-campus-submit]")) { state.modal = { type:"campusCareSubmit" }; renderCampusCaresTool(); return; }
  const campusNotes = e.target.closest("[data-campus-notes]")?.dataset.campusNotes;
  if (campusNotes) { state.modal = { type:"campusCareNotes", task: state.campusCareTasks.find(t=>t.id===campusNotes) }; renderCampusCaresTool(); return; }
  const campusAssign = e.target.closest("[data-campus-assign]")?.dataset.campusAssign;
  if (campusAssign) { state.modal = { type:"campusCareAssign", task: state.campusCareTasks.find(t=>t.id===campusAssign) }; renderCampusCaresTool(); return; }
  const editCampusLocation = e.target.closest("[data-edit-campus-location]")?.dataset.editCampusLocation;
  if (editCampusLocation) { state.modal={type:"editCampusCareLocation", location: state.campusCareLocations.find(l=>l.id===editCampusLocation)}; renderSystemAdmin(); return; }
  const editCampusStatus = e.target.closest("[data-edit-campus-status]")?.dataset.editCampusStatus;
  if (editCampusStatus) { state.modal={type:"editCampusCareStatus", status: state.campusCareStatuses.find(s=>s.id===editCampusStatus)}; renderSystemAdmin(); return; }
  const delCampusLocation = e.target.closest("[data-delete-campus-location]")?.dataset.deleteCampusLocation;
  if (delCampusLocation) { if(confirm("Hide this location?")) await hideCampusCareLocation(delCampusLocation); renderSystemAdmin(); return; }
  const delCampusStatus = e.target.closest("[data-delete-campus-status]")?.dataset.deleteCampusStatus;
  if (delCampusStatus) { if(confirm("Hide this status?")) await hideCampusCareStatus(delCampusStatus); renderSystemAdmin(); return; }
  const viewDiscussionImage=e.target.closest('[data-discussion-image-view]')?.dataset.discussionImageView;
  if(viewDiscussionImage){const src=discussionImageCache.get(viewDiscussionImage);if(src){const overlay=document.createElement('div');overlay.className='vv-discussion-lightbox';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Photo preview');const img=document.createElement('img');img.src=src;img.alt='Discussion photo enlarged';const close=document.createElement('button');close.type='button';close.className='secondary';close.textContent='✕ Close';close.addEventListener('click',()=>overlay.remove());overlay.addEventListener('click',event=>{if(event.target===overlay)overlay.remove();});overlay.append(close,img);document.body.appendChild(overlay);}return;}
  const removeDiscussionImage=e.target.closest('[data-discussion-image-remove]')?.dataset.discussionImageRemove;
  if(removeDiscussionImage){state.discussionImageRemoveConfirm=removeDiscussionImage;renderCampusCaresTool();return;}
  if(e.target.closest('[data-discussion-image-cancel]')){state.discussionImageRemoveConfirm='';renderCampusCaresTool();return;}
  const deleteDiscussionImageId=e.target.closest('[data-discussion-image-delete]')?.dataset.discussionImageDelete;
  if(deleteDiscussionImageId){await deleteDiscussionImage(deleteDiscussionImageId);return;}
  const editDiscussionId=e.target.closest('[data-discussion-edit]')?.dataset.discussionEdit;
  if(editDiscussionId){const d=state.campusCareDiscussions.find(x=>x.id===editDiscussionId);requireRecordActiveSchool(d);state.modal={type:'editCampusDiscussion',discussion:d};renderCampusCaresTool();return;}
  const openCampusDiscussion = e.target.closest("[data-open-campus-discussion]")?.dataset.openCampusDiscussion;
  if (openCampusDiscussion) { state.activeCampusDiscussionId = openCampusDiscussion; await loadDiscussionImages(state.campusCareDiscussions.find(d=>d.id===openCampusDiscussion)); renderCampusCaresTool(); return; }
  const ga=e.target.closest('[data-gallery-action]');if(ga){await galleryAction(ga.dataset.galleryAction,ga.dataset.photo);return;}
  const gc=e.target.closest('[data-gallery-category]');if(gc){await galleryCategory(gc.dataset.galleryCategory);return;}
  if(e.target.closest('[data-gallery-clear]')){appGalleryCache.reportIds.clear();renderAppCamera();return;}
  if(e.target.closest('[data-gallery-report-download]')){downloadSelectedGalleryPhotos();return;}
  const galleryCapture=e.target.closest('[data-gallery-capture]')?.dataset.galleryCapture;
  if(galleryCapture){if(galleryCapture==='camera') await openVvLiveCamera('gallery');else document.querySelector('#appGalleryUploadForm [name="files"]')?.click();return;}
  const galleryDel=e.target.closest('[data-gallery-delete]')?.dataset.galleryDelete;
  if(galleryDel){state.galleryDeleteConfirm=galleryDel;renderAppCamera();return;}
  if(e.target.closest('[data-gallery-delete-cancel]')){state.galleryDeleteConfirm='';renderAppCamera();return;}
  const galleryConfirm=e.target.closest('[data-gallery-delete-confirm]')?.dataset.galleryDeleteConfirm;
  if(galleryConfirm){const img=appGalleryCache.items.find(x=>x.id===galleryConfirm);if(img&&img.schoolId===activeSchoolContext()){await deleteDoc(doc(db,'appGalleryImages',galleryConfirm));await loadAppGallery();}state.galleryDeleteConfirm='';renderAppCamera();showToast('Gallery photo deleted.');return;}
  const galleryMove=e.target.closest('[data-gallery-move]')?.dataset.galleryMove;
  if(galleryMove){const img=appGalleryCache.items.find(x=>x.id===galleryMove);const album=document.querySelector(`[data-gallery-album="${galleryMove}"]`)?.value.trim();if(img&&img.schoolId===activeSchoolContext()&&album){await updateDoc(doc(db,'appGalleryImages',galleryMove),{album:album.slice(0,45)});await loadAppGallery();renderAppCamera();showToast('Photo moved to album.');}return;}
  const completeDiscussionId=e.target.closest("[data-complete-campus-discussion]")?.dataset.completeCampusDiscussion;
  const source=e.target.closest('[data-discussion-photo-source]')?.dataset.discussionPhotoSource;
  if(source){const form=document.getElementById('campusDiscussionImagesForm');if(source==='gallery'){appGalleryCache.selectedAlbum='All';await loadAppGallery();state.discussionGalleryPicker=form?.discussionId.value||'';renderCampusCaresTool();}else if(source==='camera'){await openVvLiveCamera('discussion');}else{form?.elements.namedItem('images')?.click();}return;}
  if(e.target.closest('[data-gallery-picker-close]')){state.discussionGalleryPicker='';renderCampusCaresTool();return;}
  const galleryUse=e.target.closest('[data-gallery-use]')?.dataset.galleryUse;if(galleryUse){await useGalleryPhoto(galleryUse);return;}
  if(completeDiscussionId){state.confirmCompleteDiscussionId=completeDiscussionId;renderCampusCaresTool();return;}
  if(e.target.closest('[data-cancel-discussion-complete]')){state.confirmCompleteDiscussionId='';renderCampusCaresTool();return;}
  const confirmComplete=e.target.closest('[data-confirm-discussion-complete]')?.dataset.confirmDiscussionComplete;
  if(confirmComplete){state.confirmCompleteDiscussionId='';await completeCampusDiscussion(confirmComplete);return;}
  const approveCampusDiscussionId = e.target.closest("[data-approve-campus-discussion]")?.dataset.approveCampusDiscussion;
  if (approveCampusDiscussionId) { await approveCampusDiscussion(approveCampusDiscussionId); return; }
  const removeCampusDiscussionId = e.target.closest("[data-remove-campus-discussion]")?.dataset.removeCampusDiscussion;
  if (removeCampusDiscussionId) { state.modal={type:"removeCampusDiscussion", discussion: state.campusCareDiscussions.find(d=>d.id===removeCampusDiscussionId)}; renderCampusCaresTool(); return; }
  const convertCampusDiscussionId = e.target.closest("[data-convert-campus-discussion]")?.dataset.convertCampusDiscussion;
  if (convertCampusDiscussionId) { state.modal={type:"campusDiscussionToTask", discussion: state.campusCareDiscussions.find(d=>d.id===convertCampusDiscussionId)}; renderCampusCaresTool(); return; }

  const receiptRequestId = e.target.closest("[data-receipt-request]")?.dataset.receiptRequest;
  if (receiptRequestId) {
    await withAppLoading("Opening receipt form...", async () => {
      state.activeReceiptRequestId = receiptRequestId;
      renderMoneyRequestsTool();
    });
    return;
  }

  if (e.target.closest("[data-add-receipt-line]")) {
    const lines = document.querySelector("#receiptLines");
    const index = lines?.querySelectorAll("[data-receipt-line]").length || 0;
    lines?.insertAdjacentHTML("beforeend", renderReceiptLine({}, index));
    return;
  }

  if (e.target.closest("[data-remove-receipt-line]")) {
    const all = Array.from(document.querySelectorAll("[data-receipt-line]"));
    if (all.length > 1) e.target.closest("[data-receipt-line]")?.remove();
    return;
  }

  const expandMoneyRequestId = e.target.closest("[data-expand-money-request]")?.dataset.expandMoneyRequest;
  if (expandMoneyRequestId) {
    await withAppLoading("Loading request details...", async () => {
      state.expandedMoneyRequestId = state.expandedMoneyRequestId === expandMoneyRequestId ? "" : expandMoneyRequestId;
      renderMoneyRequestsTool();
    });
    return;
  }

  if (denyMoneyRequestId) {
    state.modal = { type: "denyMoneyRequest", requestId: denyMoneyRequestId, stage: denyStage || "pendingDoso", error: "" };
    renderMoneyRequestsTool();
    return;
  }

  if (editDeniedMoneyRequestId) {
    const request = state.moneyRequests.find(r => r.id === editDeniedMoneyRequestId);
    state.modal = { type: "editDeniedMoneyRequest", request, error: "" };
    renderMoneyRequestsTool();
    return;
  }

  if (dosoApproveMoneyRequestId) { await withAppLoading("Opening approval...", async () => { await approveMoneyRequests([dosoApproveMoneyRequestId], "pendingDoso"); }); return; }

  if (ownerApproveMoneyRequestId) { await withAppLoading("Opening approval...", async () => { await approveMoneyRequests([ownerApproveMoneyRequestId], "pendingOwner"); }); return; }

  if (bulkMoneyApprove) { await withAppLoading("Opening bulk approval...", async () => { await approveMoneyRequests(state.selectedMoneyApprovalIds || [], bulkMoneyApprove); }); return; }

  const moneyToggle = e.target.closest("[data-money-request-toggle]")?.dataset.moneyRequestToggle;
  if (moneyToggle) {
    const sections = document.querySelector("#moneyRequestLineSections");
    const button = e.target.closest("[data-money-request-toggle]");
    const existing = sections?.querySelector(`[data-money-request-section="${moneyToggle}"]`);
    if (existing) {
      existing.remove();
      button?.classList.remove("active");
    } else if (sections) {
      const requestType = state.moneyRequestTypes.find(t => t.id === moneyToggle);
      const lineKey = crypto.randomUUID();
      sections.insertAdjacentHTML("beforeend", `
        <div class="money-request-section" data-money-request-section="${moneyToggle}">
          ${renderMoneyRequestLine(moneyToggle, lineKey)}
        </div>
      `);
      button?.classList.add("active");
      updateMoneyRequestAddButtons();
    }
    return;
  }

  const addMoneyLineTypeId = e.target.closest("[data-add-money-line]")?.dataset.addMoneyLine;
  if (addMoneyLineTypeId) {
    const clickedButton = e.target.closest("[data-add-money-line]");
    const currentLine = clickedButton?.closest(".money-request-line");
    const section = e.target.closest("[data-money-request-section]");
    const lineKey = crypto.randomUUID();
    if (currentLine) currentLine.dataset.addLineUsed = "true";
    clickedButton?.classList.add("is-hidden");
    section?.insertAdjacentHTML("beforeend", renderMoneyRequestLine(addMoneyLineTypeId, lineKey));
    updateMoneyRequestAddButtons();
    return;
  }

  if (e.target.closest("[data-remove-money-line]")) {
    const line = e.target.closest(".money-request-line");
    const section = e.target.closest("[data-money-request-section]");
    const previousLine = line?.previousElementSibling?.classList?.contains("money-request-line") ? line.previousElementSibling : null;
    line?.remove();
    if (previousLine && !previousLine.nextElementSibling) {
      previousLine.dataset.addLineUsed = "false";
    }
    if (section && !section.querySelector(".money-request-line")) {
      const typeId = section.dataset.moneyRequestSection;
      section.remove();
      document.querySelector(`[data-money-request-toggle="${typeId}"]`)?.classList.remove("active");
    }
    updateMoneyRequestAddButtons();
    return;
  }

  if (e.target.closest("[data-add-request-field]")) {
    const container = document.querySelector("#requestFieldContainer");
    if (container) {
      container.insertAdjacentHTML("beforeend", `
        <div class="request-field-row">
          <input name="fieldLabel" placeholder="Field label" />
          <select name="fieldType">
            <option value="text">Text</option>
            <option value="textarea">Long Text</option>
            <option value="number">Number</option>
            <option value="money">Money</option>
            <option value="date">Date</option>
          </select>
          <label class="check-row">
            <input type="checkbox" name="fieldRequired" />
            Required
          </label>
          <button type="button" class="danger small" data-remove-request-field>Remove</button>
        </div>
      `);
    }
    return;
  }

  if (e.target.closest("[data-remove-request-field]")) {
    e.target.closest(".request-field-row")?.remove();
    return;
  }

  if (toolId && !canOpenTool(state.session, toolId)) { showToast("This tool is not available for your account."); return; }
  if (["maps","spaces"].includes(toolId)) { state.currentView=toolId; await spacesTool.open(); return; }
  if (toolId === "music") { state.currentView="music"; await musicTool.open(); return; }
  if (toolId === "notes") { state.currentView="notes"; await notesTool.open(); return; }
  if (toolId === "links") { state.currentView="links"; linksTool.open(); return; }
  if (toolId === "weatherWatch") { state.currentView="weatherWatch"; watchWeatherDocument(); renderWeatherWatch(); return; }
  if (toolId === "events") { state.currentView="events"; await eventsTool.open(); return; }
  if (toolId === "curriculum") { await openCurriculum(); return; }
  if (toolId === "villageForms") { state.currentView="villageForms"; await villageForms.open(); return; }
  if (toolId === "huddle") { state.currentView="huddle"; await huddle.open(); return; }
  if (toolId === "campusCares") { await withAppLoading("Opening Campus Cares...", async () => { await refreshCampusCaresData(); const mode=getCampusCaresOpenPreference(); if (mode === "submitted") state.campusCaresTab = "submitted"; renderCampusCaresTool(); if (mode === "submitPopup") { state.modal = { type:"campusCareSubmit" }; renderCampusCaresTool(); } }); return; }
  if (toolId === "appCamera") { await loadAppGallery();renderAppCamera();return; }
  if (toolId === "photoPrint") { await withAppLoading("Opening Photo Print and Edit...", async () => { await loadPhotoPrintWorkspace(); renderPhotoPrintTool(); }); return; }
  if (toolId === "villageVoice") { await withAppLoading("Opening Printables...", async () => { await refreshPrintablesData(); state.printableTab = state.printableTab || "villageVoice"; renderVillageVoiceTool(); }); return; }
  if (toolId === "moneyRequests") {
    await withAppLoading("Opening Money Requests...", async () => {
      await refreshMoneyRequestsData();
      renderMoneyRequestsTool();
    });
    return;
  }
  if (toolId === "coreChampion") { await withAppLoading("Opening Core Count Champion...", async () => { await Promise.all([loadAllUsers(),loadCoreChampionRounds()]); renderCoreChampionTool(); }); return; }

  const coreOpenRound = e.target.closest("[data-core-open-round]")?.dataset.coreOpenRound;
  const coreCloseRound = e.target.closest("[data-core-close-round]")?.dataset.coreCloseRound;
  const coreNominate = e.target.closest("[data-core-nominate]");
  const coreVote = e.target.closest("[data-core-vote]");
  const coreSetWinner = e.target.closest("[data-core-set-winner]");
  const coreOpenVote = e.target.closest("[data-core-open-vote]")?.dataset.coreOpenVote;
  if (coreOpenRound) { await openCoreChampionRound(coreOpenRound); renderLeadership(); return; }
  if (coreCloseRound) { await closeCoreChampionRound(coreCloseRound); renderLeadership(); return; }
  if (coreOpenVote) { await loadCoreChampionRounds(); state.modal={type:"coreVoteRound", monthKey:coreOpenVote}; renderCoreChampionTool(); return; }
  if (coreNominate) { state.modal={type:"coreNominate", uid:coreNominate.dataset.coreNominate, monthKey:coreNominate.dataset.coreMonth}; renderCoreChampionTool(); return; }
  if (coreVote) { state.modal={type:"coreVote", uid:coreVote.dataset.coreVote, monthKey:coreVote.dataset.coreMonth}; renderCoreChampionTool(); return; }
  if (coreSetWinner) { await setCoreWinner(coreSetWinner.dataset.coreMonth, coreSetWinner.dataset.coreSetWinner); return; }

  if (toolId) {
    await withAppLoading("Opening tool...", async () => renderHome());
    return;
  }

  if (leadershipTab) {
    await withAppLoading("Loading Leadership tab...", async () => {
      state.leadershipTab = leadershipTab;
      await refreshAdminData();
      await applyCoreChampionAutoOpenIfDue();
      renderLeadership();
    });
    return;
  }
  if (ownerTab) {
    await withAppLoading("Loading Owners tab...", async () => {
      state.ownerTab = ownerTab;
      await refreshAdminData();
      renderOwnersPanel();
    });
    return;
  }

  if (editPositionId) {
    await withAppLoading("Opening position...", async () => {
      const position = state.positions.find(p => p.id === editPositionId);
      state.modal = { type: "editPosition", position };
      renderSystemAdmin();
    });
    return;
  }

  
  if (editRequestTypeId) {
    await withAppLoading("Opening request type...", async () => {
      const requestType = state.moneyRequestTypes.find(t => t.id === editRequestTypeId);
      state.modal = { type: "editMoneyRequestType", requestType };
      renderSystemAdmin();
    });
    return;
  }

  
  if (editBudgetCodeId) {
    await withAppLoading("Opening budget code...", async () => {
      const budgetCode = state.budgetCodes.find(c => c.id === editBudgetCodeId);
      state.modal = { type: "editBudgetCode", budgetCode };
      state.currentView === "ownersPanel" ? renderOwnersPanel() : renderSystemAdmin();
    });
    return;
  }

  if (deleteBudgetCodeId) {
    if (confirm("Hide this budget code?")) {
      await hideBudgetCode(deleteBudgetCodeId);
      state.modal = null;
      await refreshAdminData();
      state.currentView === "ownersPanel" ? renderOwnersPanel() : renderSystemAdmin();
    }
    return;
  }

if (deleteRequestTypeId) {
    if (confirm("Hide this request type?")) {
      await hideMoneyRequestType(deleteRequestTypeId);
      state.modal = null;
      await refreshAdminData();
      renderSystemAdmin();
    }
    return;
  }

if (editRoleId) {
    await withAppLoading("Opening role...", async () => {
      const role = state.roles.find(r => r.id === editRoleId);
      state.modal = { type: "editRole", role };
      renderSystemAdmin();
    });
    return;
  }

  if (editSchoolId) {
    await withAppLoading("Opening school...", async () => {
      const school = state.schools.find(s => s.id === editSchoolId);
      state.modal = { type: "editSchool", school };
      renderSystemAdmin();
    });
    return;
  }

  if (editUserId) {
    await withAppLoading("Opening user...", async () => {
      const user = state.users.find(u => u.uid === editUserId) || await readUser(editUserId);
      state.modal = { type: "editUser", user };
      renderLeadership();
    });
    return;
  }

  const adminLoginUid = e.target.closest("[data-admin-login-uid]")?.dataset.adminLoginUid;

  if (adminLoginUid) {
    await withAppLoading("Opening login...", async () => {
      const user = state.roster.find(u => u.uid === adminLoginUid) || await readUser(adminLoginUid);
      state.modal = { type: "adminPasswordLogin", user };
      renderLanding();
    });
    return;
  }

  const adminLoginToggle = e.target.closest("#adminLoginToggle");

  if (adminLoginToggle) {
    state.adminLoginOpen = !state.adminLoginOpen;
    renderLanding();
    return;
  }


  if (clearBrandingLogo) {
    const form = clearBrandingLogo.closest("form");
    const hidden = form?.querySelector('[name="ovaLogoData"]');
    if (hidden) hidden.value = "";
    state.appSettings = { ...(state.appSettings || {}), ovaLogoData: "" };
    renderSystemAdmin();
    return;
  }

  if (loginUid) {
    await withAppLoading("Opening login...", async () => {
      const user = state.roster.find(u => u.uid === loginUid) || await readUser(loginUid);
      rememberPickedUser(user);
      state.modal = { type: "login", user };
      renderLanding();
    });
    return;
  }
  if(e.target.closest("[data-publish-pilot-budgets]")){try{await withAppLoading("Refreshing pilot budget permissions...",publishPilotBudgetViews);showToast("Pilot budget permissions refreshed.");}catch(err){showToast("Budget access refresh failed. Retry before inviting leaders.");}return;}
  if(modalType==="pilotInvite"){if(hasFullDevAccess(state.session)){state.modal={type:"pilotInvite"};renderSystemAdmin();}return;}
  if (modalType) {
    await withAppLoading("Opening form...", async () => {
      await refreshAdminData();
      state.modal = { type: modalType };
      if (modalType === "addBudgetCode" && state.currentView === "ownersPanel") renderOwnersPanel();
      else if (["addSchool", "addPosition", "addRole", "addMoneyRequestType", "addBudgetCode", "addCampusCareLocation", "addCampusCareStatus"].includes(modalType)) renderSystemAdmin();
      else if (["addCampusDiscussion"].includes(modalType)) renderCampusCaresTool();
      else renderLeadership();
    });
    return;
  }
  if (tab) {
    await withAppLoading("Loading System Admin tab...", async () => {
      state.adminTab = tab;
      if(tab !== "firebaseMonitor") await refreshAdminDataForNavigation();
      renderSystemAdmin();
    });
    return;
  }
  if (action === "logout") { await withAppLoading("Logging out...", async () => { await logout(); }); return; }
  if (action === "curriculum") { if (!canOpenTool(state.session, "curriculum")) { showToast("Curriculum is not currently available."); return; } await openCurriculum(); return; }
  if (action === "profile") { state.modal = null; renderProfileHome(); return; }
  if (action === "home") { await withAppLoading("Loading home...", async () => renderHome()); return; }
  if (action === "onboarding") { await withAppLoading("Loading onboarding...", async () => renderOnboardingPage()); return; }
  if (action === "leadership") { if(restrictedPilot()){renderHome();return;} await withAppLoading("Opening Leadership Panel...", async () => { await refreshAdminDataForNavigation(); await applyCoreChampionAutoOpenIfDue(); renderLeadership(); }); return; }
  if (action === "ownersPanel") { if(restrictedPilot()){renderHome();return;} await withAppLoading("Opening Owners Panel...", async () => { await refreshAdminDataForNavigation(); renderOwnersPanel(); }); return; }
  if (action === "systemAdmin") { await withAppLoading("Opening System Admin...", async () => { await refreshAdminDataForNavigation(); renderSystemAdmin(); }); return; }
  if (action === "notificationSettings") { await withAppLoading("Opening notifications...", async () => { renderNotificationSettings(); }); return; }
  if (action === "admin") { await withAppLoading("Opening System Admin...", async () => { await refreshAdminDataForNavigation(); renderSystemAdmin(); }); return; }
  const voiceBlockTab = e.target.closest("[data-voice-block-tab]");
  if (voiceBlockTab) {
    const form = document.getElementById("villageVoiceForm");
    if (form) updateVillageVoiceDraftFromForm(form);
    const keepFocusId = state.expandedVillageVoiceEditorId;
    state.villageVoiceSelectedBlockTab = voiceBlockTab.dataset.voiceBlockTab || "content";
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(keepFocusId);
    return;
  }

  const openBgModal = e.target.closest("[data-open-voice-bg-modal]");
  if (openBgModal) {
    const form = document.getElementById("villageVoiceForm");
    if (form) updateVillageVoiceDraftFromForm(form);
    state.villageVoiceBgPickerId = openBgModal.dataset.openVoiceBgModal;
    state.villageVoiceSelectedBlockTab = "style";
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(state.expandedVillageVoiceEditorId);
    return;
  }
  if (e.target.closest("[data-stop-voice-bg-close]")) {
    // keep clicks inside the modal from falling through to the preview selector
  }
  const closeBgModal = e.target.matches("[data-close-voice-bg-modal]") || e.target.closest("button[data-close-voice-bg-modal]");
  if (closeBgModal) {
    state.villageVoiceBgPickerId = "";
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(state.expandedVillageVoiceEditorId);
    return;
  }
  const modalColorBtn = e.target.closest("[data-apply-voice-bg-color]");
  if (modalColorBtn) {
    const id = modalColorBtn.dataset.applyVoiceBgColor;
    const form = document.getElementById("villageVoiceForm") || modalColorBtn.closest("form");
    const color = form?.querySelector(`[data-voice-bg-modal-color="${id}"]`)?.value || "#ffffff";
    form?.querySelectorAll(`[data-block-bg-color="${id}"]`).forEach(input => { input.value = color; });
    updateVillageVoiceDraftFromForm(form);
    state.villageVoiceBgPickerId = "";
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(id);
    return;
  }

  const closeVoiceInline = e.target.closest("[data-close-voice-inline]");
  if (closeVoiceInline) {
    const form = document.getElementById("villageVoiceForm");
    if (form) updateVillageVoiceDraftFromForm(form);
    state.expandedVillageVoiceEditorId = "";
    renderVillageVoiceTool();
    return;
  }
  if (e.target.closest(".voice-inline-editor, .voice-left-block-editor")) return;
  const previewBlock = e.target.closest("[data-preview-block]");
  const previewSpecial = e.target.closest("[data-preview-special]");
  // v149: preview blocks no longer open on single click. Double-click handler below owns editing.
  if (previewBlock || previewSpecial) {
    return;
  }

  const voiceToggle = e.target.closest("[data-voice-toggle]");
  const voiceCollapse = e.target.closest("[data-voice-collapse]");
  if (voiceToggle || voiceCollapse) {
    const id = (voiceCollapse || voiceToggle).dataset.voiceCollapse || (voiceCollapse || voiceToggle).dataset.voiceToggle;
    if (e.target.matches("input, textarea, select, option")) return;
    const wasOpen = state.expandedVillageVoiceEditorId === id;
    state.expandedVillageVoiceEditorId = wasOpen ? "" : id;
    if (!wasOpen) state.villageVoiceSelectedBlockTab = "content";
    const form = document.getElementById("villageVoiceForm") || document.querySelector(".printable-builder-form");
    if (form?.dataset?.printableKind) updatePrintableDraftFromForm(form.dataset.printableKind, form);
    else if (form?.id === "doorRemindersForm") updateDoorRemindersDraftFromForm(form);
    else if (form) updateVillageVoiceDraftFromForm(form);
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(state.expandedVillageVoiceEditorId);
    return;
  }
  const clearVoiceBg = e.target.closest("[data-clear-voice-bg]");
  if (clearVoiceBg) {
    const form = clearVoiceBg.closest("form");
    const id = clearVoiceBg.dataset.clearVoiceBg;
    form?.querySelectorAll(`[data-block-bg-data="${id}"]`).forEach(input => { input.value = ""; });
    const keepFocusId = state.expandedVillageVoiceEditorId || id;
    state.villageVoiceBgPickerId = "";
    if (form?.dataset?.printableKind) updatePrintableDraftFromForm(form.dataset.printableKind, form);
    else updateVillageVoiceDraftFromForm(form);
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(keepFocusId);
    return;
  }

  const clearVoiceClip = e.target.closest("[data-clear-voice-clip]");
  if (clearVoiceClip) {
    const form = clearVoiceClip.closest("form");
    const id = clearVoiceClip.dataset.clearVoiceClip;
    form?.querySelectorAll(`[data-block-clip-data="${id}"]`).forEach(input => { input.value = ""; });
    if (form?.dataset?.printableKind) updatePrintableDraftFromForm(form.dataset.printableKind, form);
    else updateVillageVoiceDraftFromForm(form);
    renderVillageVoiceTool();
    return;
  }

  const ovaColor = e.target.closest("[data-ova-block-color]");
  if (ovaColor) {
    e.preventDefault();
    e.stopPropagation();
    const form = document.getElementById("villageVoiceForm") || ovaColor.closest("form");
    const id = ovaColor.dataset.ovaBlockColor;
    const color = ovaColor.dataset.ovaColor;
    form?.querySelectorAll(`[data-block-bg-color="${id}"]`).forEach(input => { input.value = color; input.setAttribute("value", color); });
    const custom = form?.querySelector(`[data-voice-bg-modal-color="${id}"]`);
    if (custom) custom.value = color;
    const draft = updateVillageVoiceDraftFromForm(form);
    const block = (draft.blocks || []).find(b => b.id === id);
    if (block) block.backgroundColor = color;
    state.villageVoiceDraft = { ...(state.villageVoiceDraft || {}), ...draft, blocks: draft.blocks };
    saveVillageVoiceSessionDraft(state.villageVoiceDraft);
    state.villageVoiceBgPickerId = "";
    state.expandedVillageVoiceEditorId = id;
    state.villageVoiceSelectedBlockTab = "style";
    renderVillageVoiceTool();
    focusVillageVoiceEditingSection(id);
    return;
  }


  const startVillageEditor = e.target.closest("[data-start-village-editor]");
  if (startVillageEditor) {
    state.villageVoiceEditorOpen = true;
    renderVillageVoiceTool();
    return;
  }
  const closeVillageEditor = e.target.closest("[data-close-village-editor]");
  if (closeVillageEditor) {
    const form = document.getElementById("villageVoiceForm");
    if (form) updateVillageVoiceDraftFromForm(form);
    state.villageVoiceEditorOpen = false;
    state.expandedVillageVoiceEditorId = "";
    state.villageVoiceBgPickerId = "";
    state.villageVoiceRearrangeMode = false;
    renderVillageVoiceTool();
    return;
  }

  const removeLetterlandSheet = e.target.closest("[data-remove-letterland-sheet]");
  if (removeLetterlandSheet) {
    const form = removeLetterlandSheet.closest("form") || getWeeklyThemesForm();
    setLetterlandSpriteSheetOnForm(form, "");
    window.__vvLetterlandSpriteSheet = "";
    syncLetterlandSpriteSheetToState(form, true);
    refreshLetterlandSpriteSheetStatus(form);
    await saveWeeklyThemes(form);
    await refreshAdminData();
    renderLeadership();
    showToast("Letterland sprite sheet and selected week images removed.");
    return;
  }

  const openSheetPreview = e.target.closest("[data-open-letterland-sheet-preview]");
  if (openSheetPreview) {
    openLetterlandSpritePicker("", openSheetPreview.closest("form") || document.querySelector("#weeklyThemesForm"));
    return;
  }

  const openLetterlandPicker = e.target.closest("[data-open-letterland-picker]");
  if (openLetterlandPicker) {
    openLetterlandSpritePicker(openLetterlandPicker.dataset.openLetterlandPicker, openLetterlandPicker.closest("form"));
    return;
  }

  const closeLetterlandPicker = e.target.closest("[data-close-letterland-picker]");
  if (closeLetterlandPicker || e.target.matches("[data-letterland-picker-modal]")) {
    document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
    return;
  }

  const pickedLetterlandTile = e.target.closest("[data-pick-letterland-tile]");
  if (pickedLetterlandTile) {
    const week = pickedLetterlandTile.dataset.pickerWeek || "";
    if (!week) return;
    const form = getWeeklyThemesForm();
    try {
      await applyLetterlandSpriteTileToWeek(form, week, pickedLetterlandTile.dataset.pickLetterlandTile);
      document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
      showToast("Letterland image selected. Use the floating Save button to publish it.");
    } catch (err) {
      alert(err.message || "That sprite tile could not be applied.");
    }
    return;
  }


  const clearLetterlandImage = e.target.closest("[data-clear-letterland-image]");
  if (clearLetterlandImage) {
    const week = clearLetterlandImage.dataset.clearLetterlandImage;
    const form = clearLetterlandImage.closest("form") || getWeeklyThemesForm();
    clearLetterlandWeekImage(form, week);
    await saveWeeklyThemes(form);
    await refreshAdminData();
    renderLeadership();
    showToast("Letterland week image removed.");
    return;
  }

  const applyProfileCrop = e.target.closest("[data-apply-profile-crop]");
  if (applyProfileCrop) {
    const form = applyProfileCrop.closest("form");
    const user = state.modal?.user || {};
    try {
      const cropped = await cropProfileImageToSquare(user.rawProfileImageData, user.cropZoom || 1.2, user.cropX || 50, user.cropY || 50);
      state.modal.user = { ...user, profileImageData: cropped, rawProfileImageData: "" };
      renderCurrentView();
      showToast("Photo ready. Click Save Changes to publish it.");
    } catch (err) {
      alert(err.message || "That crop could not be applied.");
    }
    return;
  }
  const cancelProfileCrop = e.target.closest("[data-cancel-profile-crop]");
  if (cancelProfileCrop) {
    state.modal.user = { ...(state.modal.user || {}), rawProfileImageData: "" };
    renderCurrentView();
    return;
  }

  if (e.target.closest("[data-close-modal]")) {
    state.modal = null;
    renderCurrentView();
    return;
  }
  if (resetPin) {
    if (confirm("Reset this user's PIN to 0000?")) await resetUserPin(resetPin);
    await refreshAdminData();
    const user = state.users.find(u => u.uid === resetPin) || await readUser(resetPin);
    state.modal = { type: "editUser", user };
    renderLeadership();
    return;
  }
  if (resetUserOnboarding) {
    const warning = "Reset onboarding progress and questionnaire answers for this user? Their login, role, position and locations will remain unchanged.";
    if (!canUseSystemAdmin(state.session)) { showToast("System administrator access required."); return; }
    if (!confirm(warning)) return;
    await resetUserForOnboarding(resetUserOnboarding);
    if(state.session.uid===resetUserOnboarding){state.modal=null;state.onboardingDay=1;renderOnboardingPage();return;}
    await refreshAdminData();
    const user = state.users.find(u => u.uid === resetUserOnboarding) || await readUser(resetUserOnboarding);
    state.modal = { type: "editUser", user };
    renderLeadership();
    return;
  }
  if (deletePositionId) {
    if (confirm("Hide this position?")) await deletePosition(deletePositionId);
    state.modal = null;
    await refreshAdminData();
    renderSystemAdmin();
    return;
  }

  if (deleteRoleId) {
    if (confirm("Hide this role?")) await deleteRole(deleteRoleId);
    state.modal = null;
    await refreshAdminData();
    renderSystemAdmin();
    return;
  }

  if (deleteUid) {
    const target=state.users.find(u=>u.uid===deleteUid);
    if(target?.pilotEnabled){if(!hasFullDevAccess(state.session))return;state.modal={type:"pilotDeactivate",user:target};renderLeadership();return;}
    if (confirm("Delete this user from Firestore? Firebase Auth deletion needs a later Cloud Function.")) await deleteAppUser(deleteUid);
    state.modal = null;
    await refreshAdminData();
    renderLeadership();
  }
});

$app.addEventListener("input", (e) => {
  const photoTextPropEl = e.target.closest?.("[data-photo-text-prop]");
  if (state.currentView === "photoPrint" && photoTextPropEl && photoTextPropEl.tagName !== "BUTTON") {
    const t = getSelectedPhotoPrintText();
    if (t) {
      const prop = photoTextPropEl.dataset.photoTextProp;
      const value = photoTextPropEl.value;
      if (!["text"].includes(prop) && !(photoTextPropEl.type === "range")) pushPhotoPrintHistory();
      if (["size","opacity","lineHeight","letterSpacing","outlineWidth"].includes(prop)) t[prop] = Number(value); else t[prop] = value;
      if (["text","font","size","bold","italic","lineHeight","letterSpacing","outlineWidth"].includes(prop)) autoSizePhotoTextBox(t);
      state.photoPrint.textDefaults = { ...(state.photoPrint.textDefaults || {}), color: t.color, size: t.size, font: t.font, align: t.align, outlineColor: t.outlineColor, outlineWidth: t.outlineWidth };
      renderPhotoPrintTool();
      clearTimeout(state.photoPrintTextSaveTimer);
      state.photoPrintTextSaveTimer = setTimeout(() => savePhotoPrintWorkspaceLocal(), 200);
    }
    return;
  }
  const photoControl = e.target.closest("[data-photo-control]")?.dataset.photoControl;
  if (photoControl) { applyPhotoControl(photoControl, e.target.value); return; }

  if (e.target.matches("[data-money-input]")) {
    e.target.value = String(e.target.value || "").replace(/[^0-9.]/g, "");
  }
  if (e.target.matches("[data-budget-code]")) {
    syncBudgetFromCode(e.target); updateBudgetBalanceHint(e.target);
  }
  if (e.target.matches("[data-profile-crop-zoom]")) {
    if (state.modal?.user) state.modal.user.cropZoom = Number(e.target.value);
    updateProfileCropPreview();
    return;
  }
  if (e.target.matches("[data-village-month]")) {
    state.villageVoiceSelectedMonth = e.target.value;
    const form = e.target.closest("form");
    if (form?.theme) form.theme.value = getSeasonTheme(e.target.value);
    renderVillageVoicePreviewOnly();
    return;
  }
  if (e.target.matches("[data-village-live]")) {
    const form = e.target.closest("form");
    const kind = form?.dataset?.printableKind;
    if (e.target.matches("[data-block-function]")) {
      if (kind) updatePrintableDraftFromForm(kind, form); else updateVillageVoiceDraftFromForm(form);
      renderVillageVoiceTool();
    } else {
      if (kind) renderPrintablePreviewOnly(kind); else renderVillageVoicePreviewOnly();
    }
    return;
  }
  if (e.target.matches("[data-budget-category]")) {
    syncBudgetFromCategory(e.target);
  }
  const likeInput = e.target.closest?.("[data-like-entry-input]");
  if (likeInput) {
    const row = likeInput.closest("[data-like-row]");
    const btn = row?.querySelector("[data-add-like-row]");
    btn?.classList.toggle("hidden", !String(likeInput.value || "").trim());
    return;
  }
  if (e.target.closest(".money-request-line")) {
    updateMoneyRequestAddButtons();
  }
});

function previewVillageVoiceBlockBgColor(blockId, color) {
  const block = document.querySelector(`[data-preview-block="${blockId}"]`);
  if (!block || !color) return;
  block.style.setProperty("--voice-block-bg", color);
  block.style.setProperty("background-color", color, "important");
}
function restoreVillageVoiceBlockBgColor(blockId) {
  const form = document.getElementById("villageVoiceForm");
  const color = form?.querySelector(`[data-block-bg-color="${blockId}"]`)?.value || "#ffffff";
  previewVillageVoiceBlockBgColor(blockId, color);
}
$app.addEventListener("mouseover", (e) => {
  const swatch = e.target.closest?.("[data-ova-block-color]");
  if (!swatch) return;
  previewVillageVoiceBlockBgColor(swatch.dataset.ovaBlockColor, swatch.dataset.ovaColor);
}, true);
$app.addEventListener("mouseout", (e) => {
  const swatch = e.target.closest?.("[data-ova-block-color]");
  if (!swatch) return;
  const to = e.relatedTarget;
  if (to && swatch.contains(to)) return;
  restoreVillageVoiceBlockBgColor(swatch.dataset.ovaBlockColor);
}, true);
$app.addEventListener("input", (e) => {
  if (e.target.matches?.("[data-voice-bg-modal-color]")) {
    previewVillageVoiceBlockBgColor(e.target.dataset.voiceBgModalColor, e.target.value);
    return;
  }
}, true);
async function awaitMaybeSavePhotoPrint() { await savePhotoPrintWorkspaceLocal(); renderPhotoPrintTool(); }
$app.addEventListener("keydown", (e) => {
  if (state.currentView === "photoPrint") {
    const editing = e.target.closest?.('input,textarea,select,[contenteditable="true"]');
    if (e.key === "Escape") { setPhotoPrintSelection([]); state.photoPrint.cropMode = false; renderPhotoPrintTool(); return; }
    if (!editing && (e.key === "Delete" || e.key === "Backspace")) { if (deletePhotoPrintSelection()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
    if ((e.ctrlKey || e.metaKey) && !editing) {
      const k = e.key.toLowerCase();
      if (k === 'c') { copyPhotoPrintSelectionToClipboard(false); e.preventDefault(); return; }
      if (k === 'x') { if (copyPhotoPrintSelectionToClipboard(true)) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
      if (k === 'v') { if (pastePhotoPrintClipboard()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
      if (k === 'z') { if (undoPhotoPrint()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
      if (k === 'y') { if (redoPhotoPrint()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
    }
  }
  const likeInput = e.target.closest?.("[data-like-entry-input]");
  if (likeInput && e.key === "Enter") {
    e.preventDefault();
    const key = likeInput.dataset.likeEntryInput;
    likeInput.closest("[data-like-rows]")?.querySelector(`[data-add-like-row="${key}"]`)?.click();
  }
}, true);

document.addEventListener("keydown", (e) => {
  if (state.currentView !== "photoPrint") return;
  const editing = e.target.closest?.('input,textarea,select,[contenteditable="true"]');
  if (editing) return;
  const key = String(e.key || "").toLowerCase();
  if (key === "delete" || key === "backspace") {
    if (deletePhotoPrintSelection()) {
      e.preventDefault();
      awaitMaybeSavePhotoPrint();
    }
    return;
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  if (key === "c") { if (copyPhotoPrintSelectionToClipboard(false)) e.preventDefault(); return; }
  if (key === "x") { if (copyPhotoPrintSelectionToClipboard(true)) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
  if (key === "v") { if (pastePhotoPrintClipboard()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
  if (key === "z") { if (undoPhotoPrint()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
  if (key === "y") { if (redoPhotoPrint()) { e.preventDefault(); awaitMaybeSavePhotoPrint(); } return; }
}, true);

$app.addEventListener("blur", (e) => {
  if (e.target.matches("[data-money-input]")) {
    formatMoneyInput(e.target);
    updateMoneyRequestAddButtons();
  }
}, true);

function villageVoiceDescribeElement(el) {
  if (!el) return null;
  const block = el.closest?.(".voice-edit-block, [data-preview-block]");
  const form = document.getElementById("villageVoiceForm");
  return {
    tag: el.tagName,
    className: el.className,
    text: (el.textContent || "").trim().slice(0, 80),
    inVillageForm: !!(form && form.contains(el)),
    closestBlockId: block?.dataset?.voiceBlock || block?.dataset?.previewBlock || "",
    closestBlockClass: block?.className || "",
    closestBlockDraggable: block?.getAttribute?.("draggable") || ""
  };
}
["pointerdown", "mousedown", "dragstart", "dragenter", "dragover", "drop", "dragend"].forEach(type => {
  $app.addEventListener(type, (e) => {
    if (!villageVoiceDndDebugOn()) return;
    const form = document.getElementById("villageVoiceForm");
    const nearVoiceBlock = e.target.closest?.(".voice-edit-block, [data-preview-block]");
    const inVoiceForm = !!(form && form.contains(e.target));
    if (!nearVoiceBlock && !inVoiceForm) return;
    const dtTypes = e.dataTransfer ? Array.from(e.dataTransfer.types || []) : [];
    villageVoiceDndLog(`event:${type}`, {
      clientX: e.clientX,
      clientY: e.clientY,
      button: e.button,
      defaultPrevented: e.defaultPrevented,
      dataTransferTypes: dtTypes,
      stateDraggedBlock: state.villageVoiceDraggedBlock || "",
      target: villageVoiceDescribeElement(e.target),
      nearestDropTarget: (() => {
        try {
          const t = getVoiceDropTarget(e);
          return t ? { id: t.dataset.voiceBlock || t.dataset.previewBlock || "", className: t.className } : null;
        } catch (err) {
          return { error: String(err) };
        }
      })()
    });
  }, true);
});

// v142: duplicate Village Voice rearrange listeners removed; pointer-only handler lives below.

$app.addEventListener("dragstart", (e) => {
  const tool = e.target.closest("[data-drag-tool]");
  if (!tool) return;
  e.dataTransfer.setData("text/plain", tool.dataset.dragTool);
  tool.classList.add("dragging");
});
$app.addEventListener("dragend", (e) => { e.target.closest("[data-drag-tool]")?.classList.remove("dragging"); });
$app.addEventListener("dragover", (e) => {
  const zone = e.target.closest("[data-tool-drop-zone]");
  const over = getHomeDropCard(e);
  if (!zone || !over) return;
  e.preventDefault();
  document.querySelectorAll(".drop-before,.drop-after").forEach(el => el.classList.remove("drop-before","drop-after"));
  const rect = over.getBoundingClientRect();
  over.classList.add(e.clientX < rect.left + rect.width / 2 ? "drop-before" : "drop-after");
});
$app.addEventListener("drop", (e) => {
  const zone = e.target.closest("[data-tool-drop-zone]");
  const over = getHomeDropCard(e);
  if (!zone || !over) return;
  e.preventDefault();
  const draggedId = e.dataTransfer.getData("text/plain");
  const targetId = over.dataset.toolCard;
  const prefs = getToolPrefs();
  let order = orderToolsForHome(getAvailableTools(state.session)).map(t => t.id).filter(id => id !== draggedId);
  const targetIndex = order.indexOf(targetId);
  const rect = over.getBoundingClientRect();
  order.splice(e.clientX < rect.left + rect.width / 2 ? targetIndex : targetIndex + 1, 0, draggedId);
  prefs.order = order;
  saveToolPrefs(prefs);
  renderHome();
});


$app.addEventListener("click", (e) => {
  if (!state.villageVoiceRearrangeMode) return;
  if (window.__vvSuppressNextVoiceClick) return;
  const choice = getVillageVoiceDndChoice(e);
  if (!choice) return;
  e.preventDefault();
  e.stopPropagation();
  applyVillageVoiceChoiceDrop(choice);
}, true);

$app.addEventListener("pointerover", (e) => {
  if (!state.villageVoiceRearrangeMode || window.__vvPointerRearrange) return;
  const choice = getVillageVoiceDndChoice(e);
  if (!choice) return;
  const draggedId = state.villageVoicePickedBlock || state.villageVoiceDraggedBlock || "";
  const targetId = choice.dataset.targetId || "";
  const place = choice.dataset.placement || "";
  if (!draggedId || !targetId || !place || draggedId === targetId) return;
  document.querySelectorAll("[data-voice-dnd-choice]").forEach(el => el.classList.toggle("active", el === choice));
  previewVillageVoiceDropLayout(draggedId, targetId, place);
}, true);

$app.addEventListener("pointermove", (e) => {
  if (!state.villageVoiceRearrangeMode || window.__vvPointerRearrange) return;
  if (state.villageVoicePickedBlock || state.villageVoiceDraggedBlock) updateVillageVoiceCursorRing(e);
}, true);

$app.addEventListener("click", (e) => {
  // v148: single-click no longer selects/edits blocks; double-click opens editing.
  return;
}, true);

$app.addEventListener("dragstart", (e) => {
  if (!state.villageVoiceRearrangeMode) return;
  const block = e.target.closest?.("[data-preview-block]");
  if (!block || !document.getElementById("villageVoiceForm")?.contains(block)) return;
  // v140: rearrange now uses pointer events only. Cancel native HTML5 drag/drop
  // so the browser does not fire a second drop after the pointer drop.
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}, true);

$app.addEventListener("dragend", (e) => {
  e.target.closest(".voice-edit-block, [data-preview-block]")?.classList.remove("dragging");
  state.villageVoiceDraggedBlock = "";
  hideVillageVoiceCursorRing();
  restoreVillageVoicePreviewAfterDropHover();
  clearVillageVoiceDropMarkers();
}, true);

$app.addEventListener("dragover", (e) => {
  if (!state.villageVoiceRearrangeMode) return;
  // v141: native HTML5 drag/drop is intentionally disabled for Village Voice.
  // The rearrange UI now uses pointerdown/move/up only. Letting native drop run
  // after pointerup caused duplicate moves/crashes in Chrome on the dot anchors.
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}, true);

$app.addEventListener("drop", (e) => {
  if (!state.villageVoiceRearrangeMode) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  villageVoiceDndLog("native-drop-suppressed", { picked: state.villageVoicePickedBlock, dragged: state.villageVoiceDraggedBlock });
}, true);

document.addEventListener("dragenter", (e) => {
  if (!state.villageVoiceRearrangeMode || window.__vvPointerRearrange) return;
  const draggedId = getVillageVoiceDraggedId(e);
  const choice = getVillageVoiceDndChoice(e);
  if (!draggedId || !choice) return;
  const targetId = choice.dataset.targetId || "";
  const place = choice.dataset.placement || "";
  if (!targetId || !place || targetId === draggedId) return;
  e.preventDefault();
  document.querySelectorAll("[data-voice-dnd-choice]").forEach(el => el.classList.toggle("active", el === choice));
  previewVillageVoiceDropLayout(draggedId, targetId, place);
}, true);



// v152: robust preview edit targeting + console debugging for double-click edit.
function villageVoiceEditDebug(...args) {
  try { console.info("[Village Voice Edit]", ...args); } catch (_) {}
}
function findVillageVoiceEditableAtEvent(e) {
  const form = document.getElementById("villageVoiceForm");
  if (!form) return { id: "", block: null, special: null, source: "no-form" };
  const directTarget = e?.target || null;
  const directInside = !!(directTarget && form.contains(directTarget));
  let block = directInside ? directTarget.closest?.("[data-preview-block]") : null;
  let special = directInside ? directTarget.closest?.("[data-preview-special]") : null;
  let source = "target";
  if ((!block && !special) && typeof document.elementsFromPoint === "function" && Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)) {
    const stack = document.elementsFromPoint(e.clientX, e.clientY) || [];
    for (const el of stack) {
      if (!el || !form.contains(el)) continue;
      block = el.closest?.("[data-preview-block]");
      special = el.closest?.("[data-preview-special]");
      if (block || special) { source = "elementsFromPoint"; break; }
    }
  }
  const id = block?.dataset?.previewBlock || special?.dataset?.previewSpecial || "";
  return { id, block, special, source, directInside, targetTag: directTarget?.tagName || "", targetClass: directTarget?.className || "" };
}
// v150: shared opener so native dblclick and quick pointer double-click both open the editor.
function openVillageVoicePreviewEditor(editId) {
  const form = document.getElementById("villageVoiceForm");
  villageVoiceEditDebug("open request", { editId, hasForm: !!form, currentExpanded: state.expandedVillageVoiceEditorId || "" });
  if (!form || !editId) return false;
  window.__vvPointerPendingRearrange = null;
  window.__vvPointerRearrange = null;
  window.__vvSuppressNextVoiceClick = false;
  state.villageVoicePickedBlock = "";
  state.villageVoiceDraggedBlock = "";
  state.villageVoiceRearrangeMode = false;
  state.villageVoiceEditorOpen = true;
  try { hideVillageVoiceCursorRing(); } catch (_) {}
  document.querySelector("[data-vv-natural-drop-hint]")?.remove();
  document.querySelector("[data-voice-dnd-choice-layer]")?.remove();
  try { updateVillageVoiceDraftFromForm(form); } catch (err) { console.warn("[Village Voice Edit] form sync skipped before opening editor", err); }
  state.expandedVillageVoiceEditorId = editId;
  state.villageVoiceSelectedBlockTab = "content";
  const keepX = window.scrollX;
  const keepY = window.scrollY;
  renderVillageVoiceTool();
  requestAnimationFrame(() => {
    window.scrollTo(keepX, keepY);
    focusVillageVoiceEditingSection(editId);
    const opened = document.querySelector(`[data-left-block-editor="${CSS.escape(editId)}"], [data-left-block-editor="flyerHeader"], [data-left-block-editor="flyerFooter"]`);
    villageVoiceEditDebug("after render", { editId, opened: !!opened, expanded: state.expandedVillageVoiceEditorId || "" });
    if (!opened) showToast("Edit panel did not open. Check console for Village Voice Edit logs.");
  });
  return true;
}

// v148: always-on natural drag; edit opens on double-click only.
function canUseVillageVoiceNaturalRearrange() {
  const form = document.getElementById("villageVoiceForm");
  if (!form) return false;
  return hasToolPermission(state.session, "villageVoice", "arrangeFlyer") || hasFullDevAccess(state.session);
}

function beginVillageVoicePointerRearrange(e, block, pending = null) {
  const id = block?.dataset?.previewBlock || pending?.id || "";
  if (!id || !canUseVillageVoiceNaturalRearrange()) return false;
  window.__vvPointerRearrange = { id, startX: pending?.startX ?? e.clientX, startY: pending?.startY ?? e.clientY, moved: true };
  window.__vvPointerPendingRearrange = null;
  state.villageVoiceRearrangeMode = true;
  state.villageVoicePickedBlock = id;
  state.villageVoiceDraggedBlock = id;
  clearVillageVoiceDropMarkers(true);
  document.querySelectorAll("[data-preview-block]").forEach(el => {
    el.classList.toggle("voice-preview-selected", el.dataset.previewBlock === id);
    el.setAttribute("draggable", "false");
  });
  renderVillageVoiceDropChoices(null, id);
  updateVillageVoiceCursorRing(e);
  villageVoiceDndLog("pointer-rearrange-start", { id, x: e.clientX, y: e.clientY });
  return true;
}

document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const form = document.getElementById("villageVoiceForm");
  if (!form || !form.contains(e.target)) return;
  if (e.target.closest?.("[data-voice-dnd-choice], .voice-close-focus-editor, input, textarea, select, button, label, .voice-left-block-editor, .voice-inline-editor")) return;
  const found = findVillageVoiceEditableAtEvent(e);
  const block = found.block;
  const editId = found.id || "";
  if (editId && e.detail >= 2) {
    villageVoiceEditDebug("pointerdown double", found);
    window.__vvPointerPendingRearrange = null;
    window.__vvPointerRearrange = null;
    if (openVillageVoicePreviewEditor(editId)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
    return;
  }
  if (!canUseVillageVoiceNaturalRearrange()) return;
  if (!block) return;
  window.__vvPointerPendingRearrange = { id: block.dataset.previewBlock || "", block, startX: e.clientX, startY: e.clientY };
}, true);

document.addEventListener("pointermove", (e) => {
  const pending = window.__vvPointerPendingRearrange;
  if (pending && !window.__vvPointerRearrange) {
    if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) <= 6) return;
    if (!beginVillageVoicePointerRearrange(e, pending.block, pending)) return;
  }
  const drag = window.__vvPointerRearrange;
  if (!drag || !canUseVillageVoiceNaturalRearrange()) return;
  drag.moved = true;
  updateVillageVoiceCursorRing(e);
  const choice = getVillageVoiceChoiceAtPoint(e.clientX, e.clientY);
  const target = choice?.__vvNaturalTarget || null;
  const choiceKey = target ? vvNaturalTargetKey(target) : "";
  if (drag.lastChoiceKey !== choiceKey) {
    drag.lastChoiceKey = choiceKey;
    drag.choiceTarget = target;
    drag.choicePlacement = choice?.dataset?.placement || "";
    if (choice) previewVillageVoiceDropLayout(drag.id, "__natural", drag.choicePlacement);
    else restoreVillageVoicePreviewAfterDropHover();
  }
  e.preventDefault();
  e.stopPropagation();
}, true);

document.addEventListener("pointerup", (e) => {
  if (window.__vvPointerPendingRearrange && !window.__vvPointerRearrange) {
    const pending = window.__vvPointerPendingRearrange;
    window.__vvPointerPendingRearrange = null;
    const now = Date.now();
    const last = window.__vvLastPreviewClick || null;
    const sameBlock = last && last.id === pending.id;
    const closeEnough = last && Math.hypot((e.clientX || 0) - (last.x || 0), (e.clientY || 0) - (last.y || 0)) < 12;
    if (sameBlock && closeEnough && now - last.time < 420) {
      window.__vvLastPreviewClick = null;
      if (openVillageVoicePreviewEditor(pending.id)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
      return;
    }
    window.__vvLastPreviewClick = { id: pending.id, x: e.clientX || pending.startX, y: e.clientY || pending.startY, time: now };
    return;
  }
  const drag = window.__vvPointerRearrange;
  if (!drag || !canUseVillageVoiceNaturalRearrange()) return;
  try {
    const finalTarget = drag.choiceTarget || getVillageVoiceChoiceAtPoint(e.clientX, e.clientY)?.__vvNaturalTarget || null;
    const choice = makeVillageVoiceNaturalChoice(finalTarget);
    if (choice) applyVillageVoiceChoiceDrop(choice, drag.id);
    else if (drag.moved) clearVillageVoicePickedBlock();
  } catch (err) {
    console.error("Village Voice pointer drop crashed", err);
    showToast("That drop did not work. Try again.");
    clearVillageVoicePickedBlock();
  } finally {
    window.__vvPointerRearrange = null;
    window.__vvPointerPendingRearrange = null;
    window.__vvSuppressNextVoiceClick = true;
    setTimeout(() => { window.__vvSuppressNextVoiceClick = false; }, 160);
  }
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}, true);

document.addEventListener("pointercancel", (e) => {
  window.__vvPointerPendingRearrange = null;
  if (!window.__vvPointerRearrange) return;
  window.__vvPointerRearrange = null;
  state.villageVoiceRearrangeMode = false;
  clearVillageVoicePickedBlock();
}, true);

document.addEventListener("click", (e) => {
  if (!window.__vvSuppressNextVoiceClick) return;
  if (!document.getElementById("villageVoiceForm")?.contains(e.target)) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}, true);

document.addEventListener("click", (e) => {
  if ((e.detail || 0) < 2) return;
  const form = document.getElementById("villageVoiceForm");
  if (!form) return;
  if (e.target.closest?.("input, textarea, select, button, label, .voice-left-block-editor, .voice-inline-editor")) return;
  const found = findVillageVoiceEditableAtEvent(e);
  const editId = found.id || "";
  villageVoiceEditDebug("click detail>=2", found);
  if (!editId) return;
  window.__vvPointerPendingRearrange = null;
  window.__vvPointerRearrange = null;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  openVillageVoicePreviewEditor(editId);
}, true);

document.addEventListener("dblclick", (e) => {
  const form = document.getElementById("villageVoiceForm");
  if (!form) return;
  if (e.target.closest?.("input, textarea, select, button, label, .voice-left-block-editor, .voice-inline-editor")) return;
  const found = findVillageVoiceEditableAtEvent(e);
  const editId = found.id || "";
  villageVoiceEditDebug("native dblclick", found);
  if (!editId) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  openVillageVoicePreviewEditor(editId);
}, true);

$app.addEventListener("submit", async (e) => {
  if (await linksTool.submit(e)) return;
  if (e.target.id === "vv-event-form") { await eventsTool.submit(e); return; }
  if (e.target.id === "vv-event-entry-form") { await eventsTool.submitEntry(e); return; }
  if (e.target.id === "vv-event-section-form") { await eventsTool.submitSection(e); return; }
  if (e.target.id === "familyPortalLoginForm") {
    e.preventDefault();
    showToast("Family accounts are not enabled yet. The Family Portal login will be connected separately.");
    return;
  }

  e.preventDefault();
  const form = e.target;
  if(form.dataset.vvSaving==="true")return;
  form.dataset.vvSaving="true";
  showAppLoading(form.id === "loginForm" ? "Logging in..." : "Saving...");
  try {
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (form.id === "curriculumFeedbackForm" || form.id === "curriculumOleForm" || form.id === "curriculumWizardForm" || form.id === "oleCatalogCategoryForm" || form.id === "oleCatalogForm") { await submitCurriculumForm(form); hideAppLoading(); return; }
    if (form.id === "publicSignupForm") {
      try { await submitPublicSignup(form); }
      catch (err) { renderPublicSignupPage(err.message || "Sign up failed. Please try again."); }
      hideAppLoading(); return;
    }
    if (form.dataset.campusAssignForm) { await assignCampusTask(form.dataset.campusAssignForm, form); hideAppLoading(); return; }
    if (form.id === "campusCareRequestForm") { await submitCampusCareRequest(form); hideAppLoading(); return; }
    if (form.id === "campusCareLocationForm") { await saveCampusCareLocation(form); await loadCampusCaresAdmin(); adminDataLoadedAt=0; renderSystemAdmin(); hideAppLoading(); return; }
    if (form.id === "campusCareStatusForm") { await saveCampusCareStatus(form); await loadCampusCaresAdmin(); adminDataLoadedAt=0; renderSystemAdmin(); hideAppLoading(); return; }
    if (form.id === "campusCareNotesForm" || form.id === "campusCareLeaderNotesForm") { await saveCampusTaskNote(form); hideAppLoading(); return; }
    if(form.id==="pilotPasswordForm"){await finishPilotPassword(form);hideAppLoading();return;}
    if(form.id==="pilotSetupForm"){await prepareLeaderPilot(form);hideAppLoading();return;}
    if(form.id==="pilotInviteForm"){await invitePilotLeader(form);hideAppLoading();return;}
    if(form.id==="pilotDeactivateForm"){await deleteAppUser(state.modal.user.uid);state.modal=null;await loadAllUsers();renderLeadership();hideAppLoading();return;}
    if (form.id === "employeeIdLoginForm") { await loginWithEmployeeId(form); hideAppLoading(); return; }
    if (form.id === "appGalleryUploadForm") {await saveAppGalleryPhotos(form);hideAppLoading();return;}
    if (form.id === "campusDiscussionImagesForm") { await saveDiscussionImages(form); hideAppLoading(); return; }
    if (form.id === "editCampusDiscussionForm") { await editCampusDiscussion(form); hideAppLoading(); return; }
    if (form.id === "campusDiscussionForm") { await saveCampusDiscussion(form); hideAppLoading(); return; }
    if (form.id === "campusDiscussionNoteForm") { await saveCampusDiscussionNote(form); hideAppLoading(); return; }
    if (form.id === "campusDiscussionSolutionForm") { await saveCampusDiscussionSolution(form); hideAppLoading(); return; }
    if (form.id === "removeCampusDiscussionForm") { await removeCampusDiscussion(form); hideAppLoading(); return; }
    if (form.id === "campusDiscussionToTaskForm") { await createCampusTaskFromDiscussion(form); hideAppLoading(); return; }
    if (form.id === "notificationSettingsForm") { await saveNotificationSettings(form); hideAppLoading(); return; }
    if (form.id === "coreChampionSettingsForm") { await saveCoreChampionSettings(form); hideAppLoading(); return; }
    if (form.id === "coreNominationForm") { await submitCoreNomination(form); hideAppLoading(); return; }
    if (form.id === "coreVoteForm") { await submitCoreVote(form); hideAppLoading(); return; }
    if (form.id === "adminPasswordLoginForm") { await adminLeaderLogin(state.modal.user, form.password.value, !!form.stayLoggedIn?.checked); hideAppLoading(); return; }
    if (form.id === "approvalPasswordForm" || form.id === "selfDosoApprovalForm") { await completeApprovalPassword(form.password.value); hideAppLoading(); return; }
    if (form.id === "nukeMoneyRequestsForm") { await completeNukeMoneyRequests(form.password.value); hideAppLoading(); return; }
    if (form.id === "nukeCampusCareRequestsForm") { await completeNukeCampusCareRequests(form.password.value); hideAppLoading(); return; }
    if (form.id === "denyMoneyRequestForm") { await denyMoneyRequest(state.modal.requestId, state.modal.stage, form.denialNote.value.trim()); hideAppLoading(); return; }
    if (form.id === "editDeniedMoneyRequestForm") { await saveEditedDeniedMoneyRequest(form); hideAppLoading(); return; }
    if (form.id === "loginForm") await loginUser(state.modal.user, form.credential.value.trim(), !!form.stayLoggedIn?.checked);
    if (form.id === "passwordSetupForm") await saveNewPassword(form.password.value);
    if (form.id === "pinChangeForm") { await saveNewPin(form.pin.value.trim()); renderCurrentView(); hideAppLoading(); return; }
    if (form.id === "selfProfileForm") { await updateSelfProfile(form); hideAppLoading(); return; }
    if (form.id === "onboardingStepForm") { await saveOnboardingStep(form); hideAppLoading(); return; }
    if (form.id === "schoolForm") { await addSchool(form); await loadSchools(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "editSchoolForm") { await updateSchool(form); await loadSchools(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "positionForm") { await addPosition(form); await loadPositions(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "editPositionForm") { await updatePosition(form); await loadPositions(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "roleForm") { await addRole(form); await loadRoles(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "moneyRequestTypeForm") { await addMoneyRequestType(form); await loadMoneyRequestTypes(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "editMoneyRequestTypeForm") { await updateMoneyRequestType(form); await loadMoneyRequestTypes(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.matches("[data-enrollment-form]")) {
      if (!canUseLeadership(state.session) || !hasToolPermission(state.session, "campusEnrollment", "manage")) throw Error("Campus enrollment permission required.");
      const schoolId = form.schoolId.value;
      if (!allowedSchoolIds().includes(schoolId)) throw Error("You can only update enrollment for your assigned campus.");
      const enrollment = Number(form.enrollment.value);
      if (!Number.isSafeInteger(enrollment) || enrollment < 0) throw Error("Enrollment must be a nonnegative whole number.");
      await setDoc(doc(db, "campusEnrollments", schoolId), { enrollment, updatedAt: serverTimestamp(), updatedBy: state.session.uid });
      await loadCampusEnrollments(); showToast("Campus enrollment saved."); renderLeadership(); hideAppLoading(); return;
    }
    if (form.id === "bulkBudgetCodesForm") {
    e.preventDefault();
    try {
      const updates = {};
      if (form.applyFormula.checked) {
        const formula = form.budgetFormula.value.trim();
        if (calculateBudgetFormula(formula, 100) === null) throw Error("Enter a valid formula.");
        updates.budgetFormula = formula;
      }
      if (form.applyRollover.checked) updates.monthlyRollover = form.monthlyRollover.checked;
      if (!Object.keys(updates).length) throw Error("Select at least one setting to update.");
      if (!window.confirm(`Apply these settings to all ${state.budgetCodes.length} budget codes?`)) return;
      await invalidatePilotBudgetViews();
      for (const code of state.budgetCodes) await updateDoc(doc(db, "budgetCodes", code.id), { ...updates, updatedAt: serverTimestamp() });
      await loadBudgetCodes();
      state.modal = null;
      await publishPilotBudgetViews();showToast(`Updated ${state.budgetCodes.length} budget codes.`);
      renderOwnersPanel();
    } catch(err) { showToast(err.message || "Unable to update budget codes."); }
    return;
  }
  if (form.id === "budgetCodeForm") { await addBudgetCode(form); await loadBudgetCodes(); adminDataLoadedAt=0; state.modal = null; state.currentView === "ownersPanel" ? renderOwnersPanel() : renderSystemAdmin(); }
    if (form.id === "editBudgetCodeForm") { await updateBudgetCode(form); await loadBudgetCodes(); adminDataLoadedAt=0; state.modal = null; state.currentView === "ownersPanel" ? renderOwnersPanel() : renderSystemAdmin(); }
    if (form.id === "moneyRequestSubmissionForm") { await submitMoneyRequest(form); hideAppLoading(); return; }
    if (form.id === "receiptUploadForm") { await saveReceiptForMoneyRequest(form); hideAppLoading(); return; }
    if (form.id === "editRoleForm") { await updateRole(form); await loadRoles(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "permissionsForm") { await savePermissionsMatrix(form); await loadRoles(); adminDataLoadedAt=0; renderSystemAdmin(); }
    if (form.id === "villageVoiceForm") { await saveVillageVoice(form); hideAppLoading(); return; }
    if (form.id === "teacherBioForm") { await saveGenericPrintable("teacherBio", form); hideAppLoading(); return; }
    if (form.id === "illnessNoticeForm") { await saveGenericPrintable("illnessNotice", form); hideAppLoading(); return; }
    if (form.id === "doorRemindersForm") { await saveDoorReminders(form); hideAppLoading(); return; }
    if (form.id === "importantDateEditForm") { await updateImportantDate(form); await loadImportantDates(); adminDataLoadedAt=0; renderLeadership(); hideAppLoading(); return; }
    if (form.id === "importantDateForm") { await addImportantDate(form); await loadImportantDates(); adminDataLoadedAt=0; renderLeadership(); hideAppLoading(); return; }
    if (form.id === "weeklyThemesForm") { if (!curriculumCanEdit()) throw new Error("Permission denied."); await saveWeeklyThemes(form); await loadWeeklyThemes(); if(state.currentView === "curriculum") renderCurriculum(); else renderLeadership(); hideAppLoading(); return; }
    if (form.id === "certificateForm") { await addCertificate(form); await loadCertificates(); adminDataLoadedAt=0; renderLeadership(); hideAppLoading(); return; }
    if (form.id === "brandingSettingsForm") { await saveBrandingSettings(form); await loadAppSettings(); adminDataLoadedAt=0; renderSystemAdmin(); hideAppLoading(); return; }
    if (form.id === "userForm") { await addUser(form); await Promise.all([loadAllUsers(),loadRoster()]); adminDataLoadedAt=0; renderLeadership(); }
    if (form.id === "editUserForm") { await updateAppUser(form); await Promise.all([loadAllUsers(),loadRoster()]); adminDataLoadedAt=0; renderLeadership(); }
    hideAppLoading();
  } catch (err) {
    hideAppLoading();
    console.error(err);
    const isPasswordForm = ["loginForm", "adminPasswordLoginForm", "approvalPasswordForm", "selfDosoApprovalForm", "nukeMoneyRequestsForm", "nukeCampusCareRequestsForm", "passwordSetupForm"].includes(form.id);
    const code = err?.code || "";
    if (isPasswordForm && (code.includes("wrong-password") || code.includes("invalid-credential") || code.includes("invalid-login-credentials") || code.includes("too-many-requests"))) {
      state.modal = { ...state.modal, error: code.includes("too-many-requests") ? "Too many attempts. Please wait a minute and try again." : "Incorrect password." };
      renderCurrentView();
      return;
    }
    if (form.id === "loginForm" && String(err.message || "").toLowerCase().includes("pin")) {
      state.modal = { ...state.modal, error: "Incorrect PIN." };
      renderCurrentView();
      return;
    }
    showToast(err.message || "Something went wrong.");
  }finally{delete form.dataset.vvSaving;}
});


/* v104 Letterland modal picker hardening
   - Modal now owns its form reference so picking works even if the click target is outside the form.
   - Preview modal includes live row/column controls and a full-sheet preview.
   - Capture-phase click handler handles picker/close before other app click logic can swallow it. */
window.__vvLetterlandActiveForm = null;


function renderLetterlandFullSheetPreview(sheet, rows, cols, meta = getLetterlandSpriteMetaFromSettings()) {
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  if (!sheet) return `<div class="empty">Upload a sprite sheet first.</div>`;
  const w = Number(meta.width || 0) || 1;
  const h = Number(meta.height || 0) || 1;
  return `<div class="letterland-full-sheet-wrap" style="--ll-sheet-w:${w};--ll-sheet-h:${h};">
    <img src="${sheet}" alt="Letterland sprite sheet preview" />
    <svg class="letterland-full-grid-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      ${Array.from({length:r*c},(_,idx)=>{ const crop=getLetterlandTileCrop(meta,r,c,idx+1); return `<g><rect x="${crop.sx}" y="${crop.sy}" width="${crop.sw}" height="${crop.sh}"></rect><text x="${crop.sx+5}" y="${crop.sy+15}">${idx+1}</text></g>`; }).join("")}
    </svg>
  </div>`;
}

function renderLetterlandSpritePickerModal(week, sheet, rows, cols) {
  const r = Math.max(1, Number(rows) || 1);
  const c = Math.max(1, Number(cols) || 1);
  const form = window.__vvLetterlandActiveForm || getWeeklyThemesForm();
  const meta = getLetterlandSpriteMetaFromForm(form);
  const isWeekPicker = !!week;
  const title = isWeekPicker ? `Choose Letterland image for Week ${week}` : "Preview / adjust Letterland Sprite Sheet";
  return `<div class="letterland-picker-backdrop" data-letterland-picker-modal data-picker-week="${escapeHtml(week || "")}">
    <div class="letterland-picker-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="letterland-picker-head">
        <div><h3>${escapeHtml(title)}</h3><p class="helper">${isWeekPicker ? "Click a tile to use it for this week." : "Adjust rows, columns, margins, and gaps until the indicator lines match each cell."}</p></div>
        <button type="button" class="secondary small" data-close-letterland-picker>Close</button>
      </div>
      ${isWeekPicker ? "" : `<div class="letterland-modal-grid-controls">
        <label>Rows<input type="number" min="1" max="20" value="${r}" data-letterland-modal-rows /></label>
        <label>Columns<input type="number" min="1" max="20" value="${c}" data-letterland-modal-cols /></label>
        <label>Left/Right margin<input type="number" min="0" max="1000" value="${escapeHtml(meta.marginX)}" data-letterland-modal-margin-x /></label>
        <label>Top/Bottom margin<input type="number" min="0" max="1000" value="${escapeHtml(meta.marginY)}" data-letterland-modal-margin-y /></label>
        <label>Column gap<input type="number" min="0" max="1000" value="${escapeHtml(meta.gapX)}" data-letterland-modal-gap-x /></label>
        <label>Row gap<input type="number" min="0" max="1000" value="${escapeHtml(meta.gapY)}" data-letterland-modal-gap-y /></label>
        <label>Cell width<input type="number" min="0" max="2000" value="${escapeHtml(meta.cellW || "")}" placeholder="auto" data-letterland-modal-cell-w /></label>
        <label>Cell height<input type="number" min="0" max="2000" value="${escapeHtml(meta.cellH || "")}" placeholder="auto" data-letterland-modal-cell-h /></label>
        <button type="button" class="secondary small" data-letterland-refresh-grid-preview>Refresh lines</button>
        <button type="button" class="secondary small" data-letterland-apply-grid>Apply + save grid</button>
      </div>
      ${renderLetterlandFullSheetPreview(sheet, r, c, meta)}`}
      <h4 class="letterland-picker-subtitle">${isWeekPicker ? "Pick a tile" : "Tile preview"}</h4>
      ${sheet ? renderLetterlandSpriteOptions(sheet, r, c, week || "", meta) : `<div class="empty">Upload a sprite sheet first.</div>`}
    </div>
  </div>`;
}

function openLetterlandSpritePicker(week, form) {
  document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
  const realForm = form || getWeeklyThemesForm();
  window.__vvLetterlandActiveForm = realForm;
  const sheet = getLetterlandSpriteSheetFromForm(realForm);
  const { rows, cols } = getLetterlandGridFromForm(realForm);
  document.body.insertAdjacentHTML("beforeend", renderLetterlandSpritePickerModal(week || "", sheet, rows, cols));
}

async function applyLetterlandModalGrid() {
  const modal = document.querySelector("[data-letterland-picker-modal]");
  const form = window.__vvLetterlandActiveForm || getWeeklyThemesForm();
  if (!modal || !form) return;
  const rows = Math.max(1, Math.min(20, Number(modal.querySelector("[data-letterland-modal-rows]")?.value || 1)));
  const cols = Math.max(1, Math.min(20, Number(modal.querySelector("[data-letterland-modal-cols]")?.value || 1)));
  const rowField = form.querySelector('[name="letterlandSpriteRows"]');
  const colField = form.querySelector('[name="letterlandSpriteCols"]');
  if (rowField) rowField.value = String(rows);
  if (colField) colField.value = String(cols);
  const marginX = Math.max(0, Number(modal.querySelector("[data-letterland-modal-margin-x]")?.value || 0));
  const marginY = Math.max(0, Number(modal.querySelector("[data-letterland-modal-margin-y]")?.value || 0));
  const gapX = Math.max(0, Number(modal.querySelector("[data-letterland-modal-gap-x]")?.value || 0));
  const gapY = Math.max(0, Number(modal.querySelector("[data-letterland-modal-gap-y]")?.value || 0));
  if (form.letterlandSpriteMarginX) form.letterlandSpriteMarginX.value = String(marginX);
  if (form.letterlandSpriteMarginY) form.letterlandSpriteMarginY.value = String(marginY);
  if (form.letterlandSpriteGapX) form.letterlandSpriteGapX.value = String(gapX);
  if (form.letterlandSpriteGapY) form.letterlandSpriteGapY.value = String(gapY);
  const cellW = Math.max(0, Number(modal.querySelector("[data-letterland-modal-cell-w]")?.value || 0));
  const cellH = Math.max(0, Number(modal.querySelector("[data-letterland-modal-cell-h]")?.value || 0));
  if (form.letterlandSpriteCellW) form.letterlandSpriteCellW.value = cellW ? String(cellW) : "";
  if (form.letterlandSpriteCellH) form.letterlandSpriteCellH.value = cellH ? String(cellH) : "";

  // Persist the grid immediately so a later week picker does not rebuild using the old saved row/column count.
  syncLetterlandSpriteSheetToState(form, false);
  const current = state.weeklyThemes.find(t => t.id === "current");
  if (current) {
    current.letterlandSpriteRows = String(rows);
    current.letterlandSpriteCols = String(cols);
    current.letterlandSpriteMarginX = String(marginX);
    current.letterlandSpriteMarginY = String(marginY);
    current.letterlandSpriteGapX = String(gapX);
    current.letterlandSpriteGapY = String(gapY);
    current.letterlandSpriteCellW = cellW ? String(cellW) : "";
    current.letterlandSpriteCellH = cellH ? String(cellH) : "";
  }
  try {
    await saveWeeklyThemes(form);
    await refreshAdminData();
  } catch (err) {
    console.warn("Could not immediately save Letterland grid.", err);
    showToast("Grid applied locally, but it could not be saved yet.");
  }

  const week = modal.dataset.pickerWeek || "";
  const sheet = getLetterlandSpriteSheetFromForm(form);
  const freshForm = getWeeklyThemesForm() || form;
  window.__vvLetterlandActiveForm = freshForm;
  refreshLetterlandSpriteSheetStatus(freshForm);
  document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
  document.body.insertAdjacentHTML("beforeend", renderLetterlandSpritePickerModal(week, sheet, rows, cols));
  showToast("Letterland grid saved.");
}

document.addEventListener("click", async function vvLetterlandModalCapture(e) {
  const closeBtn = e.target.closest?.("[data-close-letterland-picker]");
  if (closeBtn) {
    e.preventDefault();
    e.stopPropagation();
    document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
    return;
  }

  const backdrop = e.target.matches?.("[data-letterland-picker-modal]") ? e.target : null;
  if (backdrop) {
    e.preventDefault();
    e.stopPropagation();
    document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
    return;
  }

  const refreshGrid = e.target.closest?.("[data-letterland-refresh-grid-preview]");
  if (refreshGrid) {
    e.preventDefault();
    e.stopPropagation();
    const modal = refreshGrid.closest("[data-letterland-picker-modal]");
    const form = window.__vvLetterlandActiveForm || getWeeklyThemesForm();
    const rows = Math.max(1, Math.min(20, Number(modal.querySelector("[data-letterland-modal-rows]")?.value || 1)));
    const cols = Math.max(1, Math.min(20, Number(modal.querySelector("[data-letterland-modal-cols]")?.value || 1)));
    const meta = getLetterlandSpriteMetaFromForm(form);
    meta.marginX = Number(modal.querySelector("[data-letterland-modal-margin-x]")?.value || 0);
    meta.marginY = Number(modal.querySelector("[data-letterland-modal-margin-y]")?.value || 0);
    meta.gapX = Number(modal.querySelector("[data-letterland-modal-gap-x]")?.value || 0);
    meta.gapY = Number(modal.querySelector("[data-letterland-modal-gap-y]")?.value || 0);
    meta.cellW = Number(modal.querySelector("[data-letterland-modal-cell-w]")?.value || 0);
    meta.cellH = Number(modal.querySelector("[data-letterland-modal-cell-h]")?.value || 0);
    const sheet = getLetterlandSpriteSheetFromForm(form);
    const wrap = modal.querySelector(".letterland-full-sheet-wrap");
    if (wrap) wrap.outerHTML = renderLetterlandFullSheetPreview(sheet, rows, cols, meta);
    const palette = modal.querySelector(".letterland-sprite-palette");
    if (palette) palette.outerHTML = renderLetterlandSpriteOptions(sheet, rows, cols, modal.dataset.pickerWeek || "", meta);
    return;
  }

  const applyGrid = e.target.closest?.("[data-letterland-apply-grid]");
  if (applyGrid) {
    e.preventDefault();
    e.stopPropagation();
    await applyLetterlandModalGrid();
    return;
  }

  const picked = e.target.closest?.("[data-pick-letterland-tile]");
  if (picked) {
    const modal = picked.closest("[data-letterland-picker-modal]");
    const week = picked.dataset.pickerWeek || modal?.dataset.pickerWeek || "";
    if (!week) return;
    e.preventDefault();
    e.stopPropagation();
    const form = window.__vvLetterlandActiveForm || getWeeklyThemesForm();
    try {
      await applyLetterlandSpriteTileToWeek(form, week, picked.dataset.pickLetterlandTile);
      document.querySelectorAll("[data-letterland-picker-modal]").forEach(el => el.remove());
      showToast("Letterland image selected. Use the floating Save button to publish it.");
    } catch (err) {
      alert(err.message || "That sprite tile could not be applied.");
    }
  }
}, true);


document.addEventListener("click", async function vvLetterlandExtraActions(e) {
  const saveNow = e.target.closest?.("[data-save-weekly-themes-now]");
  if (saveNow) {
    e.preventDefault();
    const form = getWeeklyThemesForm();
    if (!form) return;
    try {
      await saveWeeklyThemes(form);
      await refreshAdminData();
      document.querySelectorAll('[data-weekly-theme-floating-save]').forEach(el => el.remove());
      showToast("Weekly themes saved.");
    } catch (err) { alert(err.message || "Weekly themes could not be saved."); }
    return;
  }

  const removeBg = e.target.closest?.("[data-letterland-remove-bg]");
  if (removeBg) {
    e.preventDefault();
    const form = removeBg.closest("form") || getWeeklyThemesForm();
    const sheet = getLetterlandSpriteSheetFromForm(form);
    if (!sheet) { alert("Upload a sprite sheet first."); return; }
    try {
      const color = form.querySelector("[data-letterland-bg-color]")?.value || "#ffffff";
      const tolerance = form.querySelector("[data-letterland-bg-tolerance]")?.value || 28;
      const cleaned = await removeColorFromImageDataUrl(sheet, color, tolerance);
      const dims = await getImageDimensionsFromDataUrl(cleaned);
      setLetterlandSpriteSheetOnForm(form, cleaned);
      if (form.letterlandSpriteWidth) form.letterlandSpriteWidth.value = String(dims.width || "");
      if (form.letterlandSpriteHeight) form.letterlandSpriteHeight.value = String(dims.height || "");
      syncLetterlandSpriteSheetToState(form, false);
      refreshLetterlandSpriteSheetStatus(form);
      showWeeklyThemesFloatingSave(form);
      showToast("Background color removed. Save Weekly Themes when ready.");
    } catch (err) { alert(err.message || "Could not remove that background color."); }
  }
});

(async function start() {
  applyThemePreference(getThemePreference());
  showAppLoading("Loading OVA tools...");
  try {
    clearOldAppCachesInBackground();
    const shareParam = new URLSearchParams(window.location.search).get("share");
    if(new URLSearchParams(location.search).has("employee"))state.portalChoice="team";
    if (shareParam) state.publicShareView = shareParam;
    try {
      if (!shareParam) {
        const restored = await restorePersistedSessionIfAvailable();
        if (restored) {
          renderHome();
          return;
        }
      }
      await refreshLandingData();
    } catch (err) {
      console.warn("Initial load failed. This is expected until Firebase config/rules are set.", err);
    }
    render();
  } finally {
    hideAppLoading();
  }
})();



// Ensure the crop preview is positioned when its modal first renders (including cached images).
const profileCropObserver = new MutationObserver(() => {
  const img = document.querySelector("[data-profile-crop-img]");
  if (img?.complete && img.naturalWidth) updateProfileCropPreview();
});
profileCropObserver.observe(document.body, { childList: true, subtree: true });

const obWorkspace=createWorkspace({catalog:CONTENT,escape:escapeHtml,actor:()=>state.session,start:async(user,task)=>{await updateDoc(doc(db,"users",user.uid),{onboardingActiveTask:task.id});},error:e=>showToast(e.message||String(e)),listen:(key,cb,err)=>onSnapshot(doc(db,"onboardingSessions",key),snap=>cb(snap.data()||{}),err),write:(key,patch)=>setDoc(doc(db,"onboardingSessions",key),patch,{merge:true}),complete:async id=>{const uid=state.session.uid;await updateDoc(doc(db,"users",uid),{["onboardingScheduleProgress."+id]:new Date().toISOString(),onboardingActiveTask:null,updatedAt:serverTimestamp()});state.session=await readUser(uid);renderScheduleOnboarding();}});

const eventsTool = createEvents({db,collection,doc,getDocs,addDoc,updateDoc,deleteDoc,query,where,serverTimestamp,esc:escapeHtml,schools:()=>state.schools,schoolIds:()=>allowedSchoolIds(),canManage:(schoolId)=>allowedSchoolIds().includes(schoolId)&&(hasToolPermission(state.session,"events","manage")||hasFullDevAccess(state.session)||(getUserRoleKeys(state.session).some(r=>["leader","lead","doso","owner","admin","systemadmin","dev"].includes(String(r).toLowerCase()))&&!state.roles.some(role=>getUserRoleKeys(state.session).includes(normalizeRoleKey(role.key||role.name))&&role.permissions?.events))),toast:showToast,resizeImage:resizeToolImage,shell:()=>{$app.innerHTML=pageShell('<section id="vv-events-root" class="vv-events-workspace"></section>');}});
const villageForms = createVillageForms({db,collection,doc,getDocs,getDoc,setDoc,updateDoc,deleteDoc,esc:escapeHtml,user:()=>state.session,users:()=>state.users,name:getUserUsedName,schools:()=>state.schools,canManage:()=>hasFullDevAccess(state.session)||getUserRoleKeys(state.session).some(r=>['leader','lead','doso','owner','admin','systemadmin','dev'].includes(String(r).toLowerCase())),shell:()=>{$app.innerHTML=pageShell('<section id="village-forms-root"></section><div id="huddle-toast" role="status"></div>');},toast:showToast,
  notify:(event,f)=>{const ids=event==="response"?[f.createdBy,...(f.collaborators||[]).map(c=>c.id)]:event==="published"?[...(f.audienceIds||[]),...(f.collaborators||[]).map(c=>c.id)]:[...(f.collaborators||[]).map(c=>c.id)];return notifyParticipants("villageForms",ids,event==="response"?"New form response":event==="published"?"Form published":"Form collaboration invitation",event==="response"?`A response was submitted to ${f.title}.`:`${f.title} is ready in Village Forms.`,f.schoolIds||[],"forms");}
});
const huddle = createHuddle({galleryPhotos:async schoolIds=>{const permitted=allowedSchoolIds().filter(id=>schoolIds.map(String).includes(String(id)));if(!permitted.length)return [];const snap=await getDocs(collection(db,'appGalleryImages'));return snap.docs.map(d=>({id:d.id,...d.data()})).filter(p=>permitted.includes(p.schoolId)&&typeof p.dataUrl==='string'&&p.dataUrl.startsWith('data:image/')).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));},isSystemAdmin:()=>isSystemAdmin(state.session),db,collection,doc,getDocs,getDoc,setDoc,updateDoc,query,where,runTransaction,onSnapshot,deleteDoc,esc:escapeHtml,user:()=>state.session,users:()=>state.users,name:getUserUsedName,schools:()=>state.schools,locations:()=>state.campusCareLocations,schoolName:getSchoolNameById,legacy:()=>state.campusCareDiscussions.filter(d=>campusDiscussionInUserScope(d)),compress:compressDiscussionImage,timestamp:serverTimestamp,assignable:(u,s)=>userSchoolMatchesScope([s],u)&&(hasToolPermission(u,'campusCares','assigned')||hasToolPermission(u,'campusCares','manage')),can:k=>{const defaults=hasViewedRole(state.session,k==='approve'?['doso','owner','admin','systemadmin','dev']:['leader','lead','doso','owner','admin','systemadmin','dev']);const r=state.roles.find(r=>getUserRoleKeys(getViewedRoleUser(state.session)).includes(normalizeRoleKey(r.key)));return defaults&&(!r?.permissions?.huddle?.[k]||hasToolPermission(state.session,'huddle',k));},prepare:async()=>{await Promise.all([loadAllUsers(),loadCampusCaresAdmin(),loadCampusCareDiscussions()]);},shell:()=>{$app.innerHTML=pageShell('<section id="huddle-root" class="card"></section><div id="huddle-toast" role="status"></div>');},notify:(event,h,ids)=>notifyParticipants("huddle",ids,event==="new"?"New Huddle":event==="proposal"?"New Huddle proposal":event==="approval"?"Huddle decision":"Huddle update",`An update is available in ${h.title}.`,h.schoolIds||[],"open"),
toast:m=>{const t=document.getElementById('huddle-toast');if(t){t.textContent=m;setTimeout(()=>{t.textContent=''},5000);}}});


// Close notification tray on any outside click, Escape or focus change.
document.addEventListener("pointerdown",event=>{
  if(!state.notificationsOpen)return;
  if(event.target.closest(".notification-panel,[data-toggle-notifications]"))return;
  state.notificationsOpen=false;
  document.querySelector(".notification-panel")?.remove();
},true);
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&state.notificationsOpen){
    state.notificationsOpen=false;document.querySelector(".notification-panel")?.remove();
    document.querySelector("[data-toggle-notifications]")?.focus();
  }
});


// Favorites mode is intentionally ephemeral and off by default.
let favoriteMode=false;
function favoriteModeButton(){return `<button type="button" class="secondary vv-favorite-mode ${favoriteMode?"is-on":""}" data-favorite-mode aria-pressed="${favoriteMode}" title="Toggle tab shortcut editing"><span aria-hidden="true">${favoriteMode?"★":"☆"}</span> <span>Save favorites</span><small>${favoriteMode?"On":"Off"}</small></button>`;}
let favoriteFeedbackTimer;
function favoriteFeedback(message){
  if(!document.querySelector(".vv-favorite-feedback")){const el=document.createElement("div");el.className="vv-favorite-feedback";el.setAttribute("role","status");document.body.append(el);}
  const el=document.querySelector(".vv-favorite-feedback");el.textContent=message;clearTimeout(favoriteFeedbackTimer);favoriteFeedbackTimer=setTimeout(()=>el.remove(),2500);
}
function setFavoriteMode(on){
  favoriteMode=!!on;
  document.querySelectorAll("[data-favorite-mode]").forEach(btn=>{btn.setAttribute("aria-pressed",String(favoriteMode));btn.classList.toggle("is-on",favoriteMode);btn.querySelector("span").textContent=favoriteMode?"★":"☆";btn.querySelector("small").textContent=favoriteMode?"On":"Off";});
  if(favoriteMode){decorateToolTabShortcuts();favoriteObserver.observe($app,{childList:true,subtree:true});}
  else{favoriteObserver.disconnect();document.querySelectorAll(".vv-shortcut-tab").forEach(wrap=>{const tab=wrap.querySelector("button:not([data-tab-shortcut])");if(tab)wrap.replaceWith(tab);});}
}
const FAVORITE_TAB_SELECTOR=".vv-content .nav-tabs button,.vv-content .mu-tabs button,.vv-content .vf-tabs button";
function favoriteTabKey(button){
  const d=button.dataset;
  if(d.tabShortcut)return "";
  if(d.mu==="tab")return d.id||"";
  if(d.hAction)return ["open","archive","reports"].includes(d.hAction)?d.hAction:"";
  return Object.entries(d).find(([key,val])=>key.toLowerCase().endsWith("tab")&&val)?.[1]||"";
}
function decorateToolTabShortcuts(){
  if(!favoriteMode||!state.session||!TOOL_BY_ID.has(state.currentView))return;
  document.querySelectorAll(FAVORITE_TAB_SELECTOR).forEach(button=>{
    if(button.closest(".vv-shortcut-tab"))return;
    const tabId=favoriteTabKey(button),toolId=state.currentView,label=button.textContent.trim();if(!label||!tabId)return;
    const star=document.createElement("button"),saved=isTabShortcutSaved(toolId,tabId);star.type="button";star.className="vv-shortcut-tab-star"+(saved?" is-saved":"");
    star.dataset.tabShortcut=toolId;star.dataset.tabShortcutId=tabId;star.dataset.tabShortcutLabel=label;star.textContent=saved?"★":"☆";star.title=saved?"Remove home shortcut":"Add home shortcut";
    star.setAttribute("aria-pressed",String(saved));star.setAttribute("aria-label",`${saved?"Remove":"Add"} shortcut for ${label}`);
    const wrap=document.createElement("span");wrap.className="vv-shortcut-tab";button.parentNode.insertBefore(wrap,button);wrap.append(button,star);
  });
}
const favoriteObserver=new MutationObserver(()=>{if(favoriteMode)decorateToolTabShortcuts();});

$app.addEventListener('keydown',e=>{if(e.target.matches('[data-shortcut-rename-input]')){if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();if(e.key==='Enter'&&shortcutUi.draft.trim())renameShortcut(shortcutUi.rename,shortcutUi.draft);shortcutUi.rename=null;updateShortcutBar();}}if(e.target.matches('[data-new-folder-name]')&&e.key==='Enter'){e.preventDefault();document.querySelector('[data-save-new-folder]')?.click();}});
let vvShortcutDrag=null;
$app.addEventListener('dragstart',e=>{const chip=e.target.closest('[data-shortcut-drag]');if(!chip||e.target.closest('input,button'))return;vvShortcutDrag={id:chip.dataset.shortcutDrag};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-vv-shortcut',vvShortcutDrag.id);e.dataTransfer.setData('text/plain',vvShortcutDrag.id);chip.classList.add('vv-dragging');});
$app.addEventListener('dragover',e=>{if(!vvShortcutDrag)return;const target=e.target.closest('[data-shortcut-dropzone],[data-shortcut-folder-drag],[data-shortcut-drag]');if(!target)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';document.querySelectorAll('.vv-drop-target,.vv-drop-before,.vv-drop-after').forEach(el=>el.classList.remove('vv-drop-target','vv-drop-before','vv-drop-after'));const folder=target.closest('[data-shortcut-folder-drag]');const chip=target.closest('[data-shortcut-drag]');if(folder&&(!chip||chip.dataset.shortcutDrag===vvShortcutDrag.id)){folder.classList.add('vv-drop-target');return;}if(chip&&chip.dataset.shortcutDrag!==vvShortcutDrag.id){const rect=chip.getBoundingClientRect();chip.classList.add(e.clientX<rect.left+rect.width/2?'vv-drop-before':'vv-drop-after');return;}target.closest('[data-shortcut-dropzone]')?.classList.add('vv-drop-target');});
$app.addEventListener('drop',e=>{if(!vvShortcutDrag)return;const target=e.target.closest('[data-shortcut-dropzone],[data-shortcut-folder-drag],[data-shortcut-drag]');if(!target)return;e.preventDefault();e.stopPropagation();const chip=target.closest('[data-shortcut-drag]');const folder=target.closest('[data-shortcut-folder-drag]');const zone=target.closest('[data-shortcut-dropzone]');const folderId=folder?.dataset.shortcutFolderDrag??zone?.dataset.shortcutDropzone??'';if(chip&&chip.dataset.shortcutDrag!==vvShortcutDrag.id){const before=chip.classList.contains('vv-drop-after')?null:chip.dataset.shortcutDrag;const arr=getToolPrefs().shortcuts||[];const other=arr.find(x=>x.id===chip.dataset.shortcutDrag);if(other){moveShortcut(vvShortcutDrag.id,other.folderId||'',before);if(!before){const prefs=getToolPrefs();const items=prefs.shortcuts;const at=items.findIndex(x=>x.id===vvShortcutDrag.id),to=items.findIndex(x=>x.id===chip.dataset.shortcutDrag);const [moving]=items.splice(at,1);items.splice(items.findIndex(x=>x.id===chip.dataset.shortcutDrag)+1,0,moving);saveToolPrefs(prefs);}}}else moveShortcut(vvShortcutDrag.id,folderId);vvShortcutDrag=null;updateShortcutBar();});
$app.addEventListener('dragend',()=>{vvShortcutDrag=null;document.querySelectorAll('.vv-dragging,.vv-drop-target,.vv-drop-before,.vv-drop-after').forEach(el=>el.classList.remove('vv-dragging','vv-drop-target','vv-drop-before','vv-drop-after'));});

$app.addEventListener("change", e=>{linksTool.change(e);});
// Links tool drag sorting: capture before global shortcut drag handlers.
for (const [eventName,handler] of [['dragstart','dragstart'],['dragover','dragover'],['drop','drop'],['dragend','dragend']]) {
  document.addEventListener(eventName,e=>{
    if(!e.target.closest?.('.vv-links-page'))return;
    const handled=linksTool[handler](e);
    if(handled)e.stopImmediatePropagation();
  },true);
}

configureMonitor(()=>state.currentView,()=>isSystemAdmin(state.session));

$app.addEventListener("input",e=>notesTool.change(e));
$app.addEventListener("change",e=>notesTool.change(e));
$app.addEventListener("change",e=>musicTool.change(e));
$app.addEventListener("change",e=>spacesTool.change(e));
