// Small helper to select elements
const $ = (selector) => document.querySelector(selector);

const sidebar = $(".sidebar");
const notesContainer = $(".notes");
const categoriesContainer = $(".categories");
const titleInput = $("#note-title");
const contentInput = $(".write");
const searchInput = $("#search-bar");
const favoriteBtn = $(".favorite");
const noteLocation = $(".note-location");
const wordCount = $(".editor-footer span:first-child");
const saveStatus = $(".editor-footer span:last-child");
const selectionBar = $(".selection-bar");

/* ---------- Data ---------- */
let savedData = null;
try {
  savedData = JSON.parse(localStorage.getItem("stillroom-data"));
} catch {
  savedData = null;
}

let notes = savedData?.notes || [
  { id: Date.now(), title: "Hello World", content: "Hello, I am FreO and this is my first application.", category: "Personal", favorite: false }
];
let categories = savedData?.categories || ["Personal", "Projects", "Reference"];

let activeNoteId = null;
let currentFilter = "all"; // "all", "favorites" or "category"
let currentCategory = "";
let selected = new Set();

function saveData() {
  try {
    localStorage.setItem("stillroom-data", JSON.stringify({ notes, categories }));
    saveStatus.textContent = "✓ Saved";
  } catch {
    saveStatus.textContent = "⚠ Not saved (storage full or blocked)";
  }
}

const getActiveNote = () => notes.find((note) => note.id === activeNoteId);

function makeButton(text, className, onClick) {
  const button = document.createElement("button");
  button.textContent = text;
  button.className = className;
  button.addEventListener("click", onClick);
  return button;
}

// Long press (touch / mouse hold) or right click. Returns true if the last press was long
function onLongPress(element, action) {
  let timer, startX, startY;
  let longPressed = false;
  const run = () => {
    clearTimeout(timer);
    longPressed = true;
    action();
  };
  const cancel = () => clearTimeout(timer);

  element.addEventListener("pointerdown", (event) => {
    longPressed = false;
    startX = event.clientX;
    startY = event.clientY;
    if (event.button === 0) timer = setTimeout(run, 500);
  });
  element.addEventListener("pointermove", (event) => {
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 10) cancel();
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((type) => element.addEventListener(type, cancel));
  element.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    run();
  });

  return () => {
    const result = longPressed;
    longPressed = false;
    return result;
  };
}

/* ---------- Popup in the app's own theme ---------- */
const popup = document.createElement("dialog");
popup.className = "popup";
popup.innerHTML = '<form method="dialog"><p></p><div><button value="cancel" class="popup-cancel">Cancel</button><button value="ok" class="popup-ok"></button></div></form>';
document.body.append(popup);
window.addEventListener("popstate", () => popup.close());

// Resolves to true when the OK button is pressed
function showPopup(message, okText, canCancel = true) {
  popup.querySelector("p").textContent = message;
  popup.querySelector(".popup-ok").textContent = okText;
  popup.querySelector(".popup-cancel").hidden = !canCancel;
  popup.returnValue = "";
  popup.showModal();
  return new Promise((resolve) => {
    popup.addEventListener("close", () => resolve(popup.returnValue === "ok"), { once: true });
  });
}

/* ---------- Pages ---------- */
// The phone's back button returns to the notes list
function showPage(page) {
  if (page === "notes") {
    if (history.state) history.back();
    else openNotesPage();
    return;
  }
  if (!history.state) history.pushState(page, "");
  else history.replaceState(page, "");
  document.body.dataset.view = page;
}

function openNotesPage() {
  document.body.dataset.view = "notes";
  // On phone, throw away a note that was left empty
  if (window.innerWidth < 850) {
    const note = getActiveNote();
    if (note && !note.title.trim() && !note.content.trim()) {
      notes = notes.filter((n) => n !== note);
      activeNoteId = null;
      saveData();
    }
  }
  renderNotes();
}
window.addEventListener("popstate", openNotesPage);

/* ---------- Notes list ---------- */
function visibleNotes() {
  const search = searchInput.value.toLowerCase();
  return notes.filter((note) => {
    if (currentFilter === "favorites" && !note.favorite) return false;
    if (currentFilter === "category" && note.category !== currentCategory) return false;
    return (note.title + " " + note.content).toLowerCase().includes(search);
  });
}

function renderNotes() {
  const list = visibleNotes();
  notesContainer.innerHTML = "";

  list.forEach((note) => notesContainer.append(createCard(note)));

  $(".page-title").textContent =
    currentFilter === "all" ? "All notes" : currentFilter === "favorites" ? "Favorites" : currentCategory;
  $(".note-count-list h4").textContent = list.length + (list.length === 1 ? " note" : " notes");
  updateSelectionBar();
}

function createCard(note) {
  const card = document.createElement("div");
  card.className = "note";
  card.tabIndex = 0;
  card.classList.toggle("selected", selected.has(note.id));

  const parts = [
    ["h3", "note-title", (note.favorite ? "★ " : "") + (note.title || "Untitled")],
    ["p", "note-content", note.content || "No text yet"],
    ["p", "Category", note.category]
  ];
  parts.forEach(([tag, className, text]) => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    card.append(element);
  });

  const wasLongPress = onLongPress(card, () => {
    selected.add(note.id);
    card.classList.add("selected");
    updateSelectionBar();
  });

  const open = () => {
    if (selected.size > 0) {
      if (selected.has(note.id)) selected.delete(note.id);
      else selected.add(note.id);
      card.classList.toggle("selected");
      updateSelectionBar();
      return;
    }
    activeNoteId = note.id;
    showEditor();
    showPage("editor");
  };
  card.addEventListener("click", () => {
    card.blur();
    if (!wasLongPress()) open();
  });
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter") open();
  });

  return card;
}

/* ---------- Selection and delete ---------- */
function updateSelectionBar() {
  selectionBar.hidden = selected.size === 0;
  $(".selected-count").textContent = selected.size + " selected";
}

function clearSelection() {
  selected.clear();
  renderNotes();
}

async function deleteNotes(ids) {
  const message = ids.size === 1 ? "Delete this note?" : "Delete " + ids.size + " notes?";
  if (!(await showPopup(message, "Delete"))) return false;
  notes = notes.filter((note) => !ids.has(note.id));
  if (ids.has(activeNoteId)) {
    activeNoteId = null;
    showEditor();
  }
  selected.clear();
  saveData();
  renderNotes();
  return true;
}

$(".cancel-select").addEventListener("click", clearSelection);
$(".select-all").addEventListener("click", () => {
  visibleNotes().forEach((note) => selected.add(note.id));
  renderNotes();
});
$(".delete-selected").addEventListener("click", () => deleteNotes(selected));
$(".delete-note").addEventListener("click", async () => {
  if (activeNoteId !== null && await deleteNotes(new Set([activeNoteId]))) showPage("notes");
});

/* ---------- Editor ---------- */
function showEditor() {
  const note = getActiveNote();
  document.body.classList.toggle("no-note", !note);
  if (!note) return;

  titleInput.value = note.title;
  contentInput.value = note.content;
  favoriteBtn.classList.toggle("active", note.favorite);

  noteLocation.textContent = note.category ? note.category + " › Note" : "Note";

  saveStatus.textContent = "✓ Saved";
  updateWordCount();
}

function updateWordCount() {
  const text = contentInput.value.trim();
  const count = text ? text.split(/\s+/).length : 0;
  wordCount.textContent = count + (count === 1 ? " Word" : " Words");
}

function updateNote(key, value) {
  const note = getActiveNote();
  if (!note) return;
  note[key] = value;
  saveData();
  renderNotes();
}

titleInput.addEventListener("input", () => updateNote("title", titleInput.value));
contentInput.addEventListener("input", () => {
  updateNote("content", contentInput.value);
  updateWordCount();
});
favoriteBtn.addEventListener("click", () => {
  const note = getActiveNote();
  if (!note) return;
  updateNote("favorite", !note.favorite);
  favoriteBtn.classList.toggle("active", note.favorite);
});

$(".new-note-btn").addEventListener("click", () => {
  const note = {
    id: Date.now(),
    title: "",
    content: "",
    category: currentFilter === "category" ? currentCategory : "",
    favorite: currentFilter === "favorites"
  };
  notes.unshift(note);
  activeNoteId = note.id;
  selected.clear();
  searchInput.value = "";
  saveData();
  renderNotes();
  showEditor();
  showPage("editor");
  titleInput.focus();
});

/* ---------- Sidebar and categories ---------- */
const mainButtons = sidebar.querySelectorAll(":scope > .sidebar-btns");

function setFilter(filter, category = "") {
  currentFilter = filter;
  currentCategory = category;
  searchInput.value = "";
  selected.clear();
  renderCategories();
  renderNotes();
  showPage("notes");
}

mainButtons[0].addEventListener("click", () => setFilter("all"));
mainButtons[1].addEventListener("click", () => setFilter("favorites"));

function renderCategories() {
  mainButtons[0].classList.toggle("active", currentFilter === "all");
  mainButtons[1].classList.toggle("active", currentFilter === "favorites");
  categoriesContainer.innerHTML = "";

  categories.forEach((name) => {
    const row = document.createElement("div");
    row.className = "category-row";
    const open = makeButton(name, "sidebar-btns", () => {
      if (!wasLongPress()) setFilter("category", name);
    });
    const wasLongPress = onLongPress(open, () => row.classList.add("show-actions"));
    open.classList.toggle("active", currentFilter === "category" && currentCategory === name);
    const rename = makeButton("✎", "small", () => categoryInput(row, name));
    const remove = makeButton("×", "small", () => deleteCategory(name));
    rename.title = "Rename";
    remove.title = "Delete";
    row.append(open, rename, remove);
    categoriesContainer.append(row);
  });
}

// One input box for both adding and renaming a category
function categoryInput(row, oldName) {
  const input = document.createElement("input");
  input.className = "sidebar-btns";
  input.placeholder = "Category name";
  input.value = oldName || "";
  input.setAttribute("enterkeyhint", "done");
  if (row) row.replaceWith(input);
  else categoriesContainer.append(input);
  input.focus();

  let finished = false;
  function finish(save) {
    if (finished) return;
    finished = true;
    const name = input.value.trim();
    const exists = categories.some((c) => c !== oldName && c.toLowerCase() === name.toLowerCase());

    if (save && name && exists) showPopup("This category already exists.", "OK", false);
    else if (save && name) {
      if (oldName) {
        categories[categories.indexOf(oldName)] = name;
        notes.forEach((note) => {
          if (note.category === oldName) note.category = name;
        });
        if (currentCategory === oldName) currentCategory = name;
      } else {
        categories.push(name);
      }
      saveData();
    }
    renderCategories();
    renderNotes();
    showEditor();
  }

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  });
  input.addEventListener("blur", () => finish(true));
}

async function deleteCategory(name) {
  if (!(await showPopup('Delete "' + name + '"? Its notes will be kept.', "Delete"))) return;
  categories = categories.filter((c) => c !== name);
  notes.forEach((note) => {
    if (note.category === name) note.category = "";
  });
  if (currentCategory === name) {
    currentFilter = "all";
    currentCategory = "";
  }
  saveData();
  renderCategories();
  renderNotes();
  showEditor();
}

$(".plus-icon").addEventListener("click", () => {
  const open = categoriesContainer.querySelector("input");
  if (open) open.focus();
  else categoryInput();
});

// Tapping anywhere else hides the rename and delete buttons
document.addEventListener("pointerdown", (event) => {
  document.querySelectorAll(".category-row.show-actions").forEach((row) => {
    if (!row.contains(event.target)) row.classList.remove("show-actions");
  });
});

/* ---------- Other ---------- */
$(".menu-btn").addEventListener("click", () => showPage("sidebar"));
$(".close-btn").addEventListener("click", () => showPage("notes"));
$(".back-btn").addEventListener("click", () => showPage("notes"));
$(".brand").addEventListener("click", () => setFilter("all"));
searchInput.addEventListener("input", renderNotes);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && selected.size > 0) clearSelection();
});

// First display
history.replaceState(null, "");
if (window.innerWidth >= 850) activeNoteId = notes[0]?.id ?? null;
renderCategories();
renderNotes();
showEditor();

/* ---------- Installable app ---------- */
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js");
}
// Ask the browser not to clear the notes when storage runs low
navigator.storage?.persist?.();
