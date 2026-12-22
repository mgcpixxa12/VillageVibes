// Registry of implemented home-screen routes and first-install defaults.
// Names, descriptions, artwork, activation and role access are read from appTools
// once configured. The seed paths below are NEVER used as rendering fallbacks.
export const TOOL_CATALOG = [
  {id:"maps",title:"Map Creator",icon:"▦",desc:"Space maps and version history.",seedArtwork:"tool-logos/maps.png"},
  {id:"spaces",title:"Locations & Spaces",icon:"⌂",desc:"Manage classroom and space records.",seedArtwork:"tool-logos/spaces.png"},
  {id:"music",title:"Music",icon:"♫",desc:"Upload audio, build playlists and listen.",seedArtwork:"tool-logos/music.png"},
  {id:"notes",title:"Notes",icon:"📓",desc:"Create notes, dynamic logs and shareable reports.",seedArtwork:"tool-logos/notes.png"},
  {id:"links",title:"Links",icon:"🔗",desc:"Save, share, and send useful school links.",seedArtwork:"tool-logos/links.png"},
  {id:"villageForms",title:"Village Forms",icon:"📝",desc:"Build forms, use templates and collect responses.",seedArtwork:"tool-logos/villageForms.png"},
  {id:"huddle",title:"The Huddle",icon:"💬",desc:"Collaborate, propose solutions and assign approved tasks.",seedArtwork:"tool-logos/huddle.png"},
  {id:"weatherWatch",title:"Weather Watch",icon:"☀",desc:"Campus outdoor-play status, latest conditions and leader refresh.",seedArtwork:"tool-logos/weatherWatch.png"},
  {id:"events",title:"Events",icon:"📅",desc:"School event planning and historical records.",seedArtwork:"tool-logos/events.png"},
  {id:"moneyRequests",title:"Money Requests",icon:"$",desc:"Submit, review, or process money requests based on your role permissions.",seedArtwork:"tool-logos/moneyRequests.png"},
  {id:"campusCares",title:"Campus Cares",icon:"C",desc:"Submit, track, assign, and complete campus care tasks.",seedArtwork:"tool-logos/campusCares.png"},
  {id:"appCamera",title:"App Camera",icon:"📸",desc:"Capture, organize, and reuse school photos.",seedArtwork:"tool-logos/appCamera.png"},
  {id:"photoPrint",title:"Photo Print and Edit",icon:"📷",desc:"Arrange classroom photos on standard copy paper, then print or save as PDF.",seedArtwork:"tool-logos/photoPrint.png"},
  {id:"coreChampion",title:"Core Count Champion",icon:"★",desc:"Nominate and vote for the monthly Core Counts Champion.",seedArtwork:"tool-logos/coreChampion.png"},
  {id:"villageVoice",title:"Printables",icon:"P",desc:"Create and export school printables.",seedArtwork:"tool-logos/villageVoice.png"},
  {id:"curriculum",title:"Curriculum",icon:"📚",desc:"Weekly themes, OLE kits, feedback, and printables.",seedArtwork:"tool-logos/curriculum.png"}
];
export const TOOL_BY_ID = new Map(TOOL_CATALOG.map(tool=>[tool.id,tool]));
// Legacy non-tile settings retain their existing granular permission controls.
export const EXTRA_TOOL_DEFAULTS = [
  {id:"notifications",title:"Notifications",desc:"Notification preferences and access.",seedArtwork:"tool-logos/notifications.png"},
  {id:"campusEnrollment",title:"Campus Enrollment",desc:"Campus enrollment and budget calculations."}
];
// Never overwrite a customized or deliberately removed picture. Existing
// v324 empty imageData values weren't an explicit remove operation.
export function missingToolDefaults(tool, existing={}) {
  const patch={};
  if(!existing.key)patch.key=tool.id;
  if(!Object.hasOwn(existing,"name")||!existing.name)patch.name=tool.title;
  if(!Object.hasOwn(existing,"description"))patch.description=tool.desc||"";
  if(!Object.hasOwn(existing,"active"))patch.active=true;
  if(!existing.artworkConfigured){
    if(!existing.imageData&&tool.seedArtwork)patch.imageData=tool.seedArtwork;
    patch.artworkConfigured=true;
  }
  return patch;
}
