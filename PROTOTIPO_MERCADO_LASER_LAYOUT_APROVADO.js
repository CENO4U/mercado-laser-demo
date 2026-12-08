"use strict";

const byId = (id) => document.getElementById(id);
const routes = {
  home: "inicio",
  photo: "foto",
  projects: "projetos",
  templates: "modelos",
  tools: "ferramentas",
  measures: "medidas",
  plan: "plano-de-corte",
};
const tabs = ["home", "projects", "templates", "tools"];
const models = {
  box: { name: "Caixa com encaixe", category: "Caixas", values: [160, 120, 80] },
  stand: { name: "Suporte de celular", category: "Suportes", values: [90, 85, 140] },
  plaque: { name: "Placa decorativa", category: "Placas", values: [300, null, 120] },
  keyring: { name: "Chaveiro", category: "Chaveiros", values: [50, null, 50] },
};
const dimensionFields = [
  { id: "width", label: "Largura", min: 1, max: 9999, step: 1 },
  { id: "depth", label: "Profundidade", min: 1, max: 9999, step: 1 },
  { id: "height", label: "Altura", min: 1, max: 9999, step: 1 },
];
const cutFields = [
  { id: "kerf", label: "Kerf (largura do corte)", min: 0, max: 99, step: 0.1 },
  { id: "spacing", label: "Distância entre peças", min: 0, max: 999, step: 1 },
];
const dialog = byId("dialog");
const content = byId("content");
const screens = document.querySelectorAll(".screen");
const actionBars = document.querySelectorAll("[data-actions]");
const tabButtons = document.querySelectorAll("[data-tab]");
const thicknessButtons = document.querySelectorAll("[data-thickness]");
const saved = new Map();
const fileUrls = new WeakMap();
let project = newProject("box");
let photoFiles = [];
let photoExample = false;
let statusTimer;
let current;
let sourceTab;

function newProject(model, details = {}) {
  return {
    model,
    name: models[model].name,
    values: Object.fromEntries(dimensionFields.map(({ id }, i) => [id, models[model].values[i]])),
    material: "MDF",
    thickness: 3,
    quantity: 1,
    sheet: "600",
    kerf: 0.2,
    spacing: 4,
    files: [],
    ...details,
  };
}

function notify(message = "") {
  clearTimeout(statusTimer);
  byId("status").textContent = message;
  if (message) statusTimer = setTimeout(notify, 4200);
}

function showScreen(focus = true) {
  const slug = location.hash.slice(1);
  current = Object.keys(routes).find((key) => routes[key] === slug) ?? "home";
  sourceTab = tabs.includes(current) ? current : history.state?.tab ?? "home";
  if (dialog.open) dialog.close();
  if (current === "projects") renderProjects();
  screens.forEach((screen) => { screen.hidden = screen.id !== current; });
  actionBars.forEach((bar) => { bar.hidden = bar.dataset.actions !== current; });
  tabButtons.forEach((button) => {
    if (button.dataset.tab === sourceTab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  notify();
  content.scrollTop = 0;
  if (focus) byId(`title-${current}`).focus({ preventScroll: true });
}

function go(screen) {
  if (screen === current) {
    if (dialog.open) dialog.close();
    return;
  }
  const depth = (history.state?.depth ?? 0) + 1;
  history.pushState({ depth, tab: sourceTab }, "", `#${routes[screen]}`);
  showScreen();
}

function goBack() {
  if (history.state?.depth) {
    history.back();
    return;
  }
  const previous = current === "plan" ? "measures" : "home";
  history.replaceState({ depth: 0 }, "", `#${routes[previous]}`);
  showScreen();
}

function format(value) {
  return String(value).replace(".", ",");
}

function getValue(field) {
  return project.values[field] ?? project[field];
}

function setValue({ id, min, max, step }, value) {
  const precision = step < 1 ? 10 : 1;
  const number = Math.min(max, Math.max(min, Math.round(value * precision) / precision));
  if (Object.hasOwn(project.values, id)) {
    project.values[id] = number;
    byId(`mark-${id}`).textContent = `${format(number)} mm`;
  } else {
    project[id] = number;
  }
  byId(id).value = id in project.values ? number : `${format(number)} mm`;
}

function buildControls(fields, target) {
  const isDimension = target === "dimensions";
  for (const field of fields) {
    const { id, label, min, max, step } = field;
    const row = document.createElement("div");
    row.className = "number-row";
    row.id = `row-${id}`;
    row.innerHTML = `
      <label for="${id}">${label}${isDimension ? " (mm)" : ""}</label>
      <div class="stepper">
        <input id="${id}" type="${isDimension ? "number" : "text"}" inputmode="${isDimension ? "numeric" : "decimal"}">
        <button class="step-button" type="button" aria-label="Diminuir ${label.toLowerCase()}">−</button>
        <button class="step-button" type="button" aria-label="Aumentar ${label.toLowerCase()}">+</button>
      </div>`;
    const input = row.querySelector("input");
    const [less, more] = row.querySelectorAll("button");
    if (isDimension) {
      input.min = min;
      input.max = max;
      input.step = step;
    } else {
      input.addEventListener("focus", () => { input.value = format(getValue(id)); });
      input.addEventListener("blur", () => { input.value = `${format(getValue(id))} mm`; });
    }
    input.addEventListener("change", () => {
      const text = input.value.replace(/\s*mm$/, "").trim();
      const value = Number(text.replace(",", "."));
      setValue(field, text && Number.isFinite(value) ? value : getValue(id));
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") input.blur();
    });
    less.addEventListener("click", () => setValue(field, getValue(id) - step));
    more.addEventListener("click", () => setValue(field, getValue(id) + step));
    byId(target).append(row);
  }
}

function setThickness(value) {
  project.thickness = Number(value);
  byId("cut-thickness").value = value;
  thicknessButtons.forEach((button) => {
    button.setAttribute("aria-pressed", Number(button.dataset.thickness) === project.thickness);
  });
}

function getPhoto(file, caption) {
  if (!fileUrls.has(file)) fileUrls.set(file, URL.createObjectURL(file));
  const img = document.createElement("img");
  img.src = fileUrls.get(file);
  img.alt = caption;
  return img;
}

function renderPreview() {
  const box = project.model === "box" && !project.files.length;
  const alternate = byId("alternate-preview");
  byId("box-preview").hidden = !box;
  alternate.hidden = box;
  alternate.replaceChildren();
  if (box) return;
  const figcaption = document.createElement("p");
  if (project.files.length) {
    alternate.append(getPhoto(project.files[0], "Foto de referência do objeto"));
    figcaption.textContent = "Foto de referência";
  } else {
    const art = document.createElement("div");
    art.className = `art art-${project.model}`;
    art.setAttribute("role", "img");
    art.setAttribute("aria-label", models[project.model].name);
    alternate.append(art);
    figcaption.textContent = project.model === "stand" ? "Foto de exemplo" : "Ilustração com cotas de exemplo";
  }
  alternate.append(figcaption);
}

function renderProject() {
  byId("measures-name").textContent = project.name;
  byId("plan-name").textContent = project.name;
  byId("plan-box").hidden = project.model !== "box";
  byId("plan-stand").hidden = project.model !== "stand";
  const hasPlanPreview = project.model === "box" || project.model === "stand";
  byId("plan-no-preview").hidden = hasPlanPreview;
  byId("plan-caption").hidden = !hasPlanPreview;
  byId("material").value = project.material;
  byId("material-chip").textContent = project.material;
  byId("quantity").value = project.quantity;
  byId("sheet").value = project.sheet;
  setThickness(project.thickness);
  for (const field of dimensionFields) {
    const value = project.values[field.id];
    byId(`row-${field.id}`).hidden = value === null;
    if (value !== null) setValue(field, value);
  }
  for (const field of cutFields) setValue(field, project[field.id]);
  renderPreview();
}

function openProject(next) {
  project = { ...next, values: { ...next.values }, files: [...next.files] };
  byId("advanced").open = false;
  renderProject();
  go("measures");
}

function makeButton(label, listener, className = "button") {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.className = className;
  button.addEventListener("click", listener);
  return button;
}

function projectItem(name, detail, handler) {
  const item = makeButton(name, handler, "list-item");
  const kind = document.createElement("small");
  kind.textContent = detail;
  item.append(kind);
  return item;
}

function renderProjects() {
  const example = projectItem(models.box.name, "Exemplo", () => openProject(newProject("box")));
  const drafts = Array.from(saved.values(), (draft) => projectItem(draft.name, "Rascunho", () => openProject(draft)));
  byId("project-list").replaceChildren(...drafts, example);
}

function fillModelChoices() {
  for (const [id, { name, category }] of Object.entries(models)) {
    byId("model-list").append(projectItem(name, category, () => openProject(newProject(id))));
    byId("photo-kind").add(new Option(name, id));
  }
}

function renderPhotos() {
  const ready = photoExample || photoFiles.length > 0;
  byId("photo-list").hidden = photoFiles.length === 0;
  byId("photo-example").hidden = photoFiles.length > 0;
  byId("photo-confirmation").hidden = !ready;
  byId("use-photo-example").hidden = ready;
  byId("confirm-photo").hidden = !ready;
  const views = photoFiles.map((file, index) => {
    const item = document.createElement("li");
    const remove = makeButton("×", () => {
      photoFiles.splice(index, 1);
      renderPhotos();
      byId("photo-list").querySelector("button")?.focus();
      if (!photoFiles.length) byId("use-photo-example").focus();
    }, "remove-photo");
    remove.setAttribute("aria-label", `Remover vista ${index + 1}`);
    item.append(getPhoto(file, `Vista ${index + 1}`), remove);
    return item;
  });
  byId("photo-list").replaceChildren(...views);
}

function chooseFile(id) {
  const picker = byId(id);
  picker.value = "";
  picker.click();
}

function showDialog(title, message, ...buttons) {
  byId("dialog-title").textContent = title;
  byId("dialog-text").textContent = message;
  byId("dialog-actions").replaceChildren(...buttons);
  if (!dialog.open) dialog.showModal();
}

function importDialog() {
  showDialog("Importar DXF", "Selecione um DXF para demonstrar a importação.",
    makeButton("Selecionar DXF", () => chooseFile("dxf"), "button red"),
    makeButton("Usar exemplo", () => {
      openProject(newProject("box"));
      notify("Importação simulada.");
    }));
}

function exportDialog(formatName) {
  showDialog(`Exportar ${formatName}`, "A exportação é simulada. A demonstração termina nesta tela.",
    makeButton("Simular exportação", () => {
      dialog.close();
      notify(`Exportação ${formatName} simulada.`);
    }, "button red"));
}

function saveDialog() {
  const form = document.createElement("form");
  const label = document.createElement("label");
  const name = document.createElement("input");
  const save = document.createElement("button");
  label.textContent = "Nome do projeto";
  name.value = project.name;
  name.required = true;
  name.maxLength = 48;
  save.type = "submit";
  save.className = "button red";
  save.textContent = "Salvar";
  label.append(name);
  form.append(label, save);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const cleanName = name.value.trim();
    if (!cleanName) {
      name.value = "";
      name.reportValidity();
      return;
    }
    project.name = cleanName;
    project.id ??= Symbol();
    saved.set(project.id, { ...project, values: { ...project.values }, files: [...project.files] });
    renderProject();
    dialog.close();
    notify("Rascunho salvo nesta sessão.");
  });
  showDialog("Salvar rascunho", "O rascunho fica disponível em Projetos durante esta sessão.", form);
  name.focus();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { open, tab, file, thickness, export: formatName, dialog: modal } = button.dataset;
  if (tab) go(tab);
  if (open === "photo") {
    photoFiles = [];
    photoExample = false;
    byId("photo-kind").value = "stand";
    renderPhotos();
  }
  if (open === "adjustments") {
    go("measures");
    byId("advanced").open = true;
    byId("advanced").querySelector("summary").focus();
  } else if (open) {
    go(open);
  }
  if (button.hasAttribute("data-back")) goBack();
  if (file) chooseFile(file);
  if (thickness) setThickness(thickness);
  if (modal === "import") importDialog();
  if (modal === "save") saveDialog();
  if (formatName) exportDialog(formatName);
});

byId("material").addEventListener("change", ({ target }) => {
  project.material = target.value;
  byId("material-chip").textContent = project.material;
});
byId("cut-thickness").addEventListener("change", ({ target }) => setThickness(target.value));
byId("sheet").addEventListener("change", ({ target }) => { project.sheet = target.value; });
byId("quantity").addEventListener("change", ({ target }) => {
  const value = target.valueAsNumber;
  if (Number.isFinite(value)) project.quantity = Math.max(1, Math.min(999, Math.round(value)));
  target.value = project.quantity;
});

for (const id of ["camera", "gallery"]) {
  byId(id).addEventListener("change", ({ target }) => {
    const selected = Array.from(target.files);
    const photos = selected.filter((file) => file.type.startsWith("image/"));
    if (photos.length) {
      if (!photoFiles.length) byId("photo-kind").value = "stand";
      photoFiles.push(...photos);
      photoExample = false;
      renderPhotos();
    }
    if (photos.length < selected.length) notify("Selecione arquivos de imagem.");
  });
}
byId("use-photo-example").addEventListener("click", () => {
  photoExample = true;
  byId("photo-kind").value = "stand";
  renderPhotos();
  byId("photo-kind").focus();
});
byId("confirm-photo").addEventListener("click", () => {
  openProject(newProject(byId("photo-kind").value, { files: [...photoFiles] }));
});
byId("dxf").addEventListener("change", ({ target }) => {
  const file = target.files[0];
  if (!file) return;
  if (!/\.dxf$/i.test(file.name)) {
    byId("dialog-text").textContent = "Escolha um arquivo com extensão .dxf.";
    return;
  }
  openProject(newProject("box", { name: file.name.replace(/\.dxf$/i, "") || models.box.name }));
  notify("Importação simulada. Confira as medidas de exemplo.");
});

buildControls(dimensionFields, "dimensions");
buildControls(cutFields, "cut-values");
fillModelChoices();
renderProject();
history.replaceState({ depth: 0 }, "");
showScreen(false);
window.addEventListener("popstate", () => showScreen());
