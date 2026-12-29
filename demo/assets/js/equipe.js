/* App da equipe: lista simples de tarefas para celular e tablet. */
(function () {
  "use strict";

  const { ready, escapeHTML, $, $$, toast } = window.Hospede;
  const params = new URLSearchParams(location.search);
  const state = {
    store: null,
    tenant: null,
    mode: params.get("mode") === "tablet" ? "tablet" : "phone",
    tabletUnlocked: false,
    staffId: params.get("staff") || "",
    selected: new Set()
  };

  const activeTeam = () =>
    (state.store?.state.staff || []).filter(
      (person) => person.status === "Ativo" && ["Governança", "Manutenção"].includes(person.role)
    );

  const currentStaff = () =>
    activeTeam().find((person) => person.id === state.staffId) ||
    activeTeam().find((person) => person.name === "Bia") ||
    activeTeam()[0] ||
    null;

  const syncBackLink = () => {
    const back = $("#equipe-back");
    if (!back || !state.tenant) return;
    const person = (state.store?.state.staff || []).find((item) => item.id === state.staffId) || currentStaff();
    const personRole = person && window.Hospede.roleForStaff ? window.Hospede.roleForStaff(person) : "";
    const query = new URLSearchParams({
      tenant: state.tenant.slug,
      panel: "housekeeping",
      role: personRole || window.Hospede.role || "recepcao",
      staff: person?.id || state.staffId || ""
    });
    back.href = `pms.html?${query.toString()}`;
  };

  const tasksFor = () => {
    if (state.mode === "tablet" && !state.tabletUnlocked) return [];
    const tasks = (state.store?.state.tasks || []).filter(
      (task) => task.status !== "Concluída" && ["limpeza", "manutencao", "governanca"].includes(task.kind)
    );
    if (state.mode === "tablet") {
      return tasks.filter((task) => task.kind === "limpeza");
    }
    const staff = currentStaff();
    return tasks.filter((task) => task.assigneeId === staff?.id);
  };

  const doneToday = () => {
    const today = new Date().toDateString();
    return (state.store?.state.tasks || [])
      .filter(
        (task) =>
          task.status === "Concluída" &&
          task.completedAt &&
          new Date(task.completedAt).toDateString() === today
      )
      .slice(0, 8);
  };

  const taskLabel = (task) => {
    const room = state.store.state.rooms.find((item) => String(item.number) === String(task.room));
    const phase =
      room?.phase === "final-inspection"
        ? "Aguardando vistoria final"
        : room?.phase === "cleaning"
          ? "Em limpeza"
          : room?.phase === "maintenance"
            ? "Em manutenção"
            : "Pendente";
    return `${task.task} · ${task.priority} · ${phase}`;
  };

  const renderProfiles = () => {
    const select = $("#equipe-staff");
    if (!select) return;
    const staff = activeTeam();
    if (!staff.some((person) => person.id === state.staffId)) state.staffId = staff[0]?.id || "";
    select.innerHTML = staff
      .map(
        (person) =>
          `<option value="${escapeHTML(person.id)}"${person.id === state.staffId ? " selected" : ""}>${escapeHTML(
            person.name
          )} · ${escapeHTML(person.role)}</option>`
      )
      .join("");
    const note = $("#equipe-profile-note");
    if (note) note.textContent = "Você vê apenas as tarefas designadas para este perfil.";
  };

  const renderList = () => {
    const host = $("#equipe-list");
    if (state.mode === "tablet" && !state.tabletUnlocked) {
      $("#equipe-count").textContent = "Bloqueado";
      $("#equipe-list-title").textContent = "Tablet bloqueado";
      host.innerHTML = `<p class="equipe-empty">Digite o código do tablet para ver os quartos.</p>`;
      return;
    }
    const tasks = tasksFor();
    const staff = currentStaff();
    $("#equipe-count").textContent = `${tasks.length} pendente(s)`;
    $("#equipe-list-title").textContent =
      state.mode === "tablet" ? "Quartos para limpar" : `Tarefas de ${staff?.name || "equipe"}`;
    $("#equipe-mode-label").textContent = state.mode === "tablet" ? "Tablet" : "Celular";
    host.innerHTML =
      tasks
        .map(
          (task) => `<div class="equipe-task" data-task-row="${escapeHTML(task.id)}">
            ${
              state.mode === "tablet"
                ? `<label class="equipe-check"><input type="checkbox" data-select-task="${escapeHTML(
                    task.id
                  )}"${state.selected.has(task.id) ? " checked" : ""}><span class="sr-only">Selecionar quarto ${escapeHTML(
                    task.room
                  )}</span></label>`
                : `<span class="equipe-task__room">${escapeHTML(task.room)}</span>`
            }
            <div class="equipe-task__body"><strong>Quarto ${escapeHTML(task.room)} · ${escapeHTML(
              task.task
            )}</strong><span>${escapeHTML(taskLabel(task))} · ${escapeHTML(task.assignee || "Equipe")}</span></div>
            <div class="equipe-task__actions"><button class="pms-btn pms-btn--primary" type="button" data-complete-task="${escapeHTML(
              task.id
            )}">Concluir</button></div>
          </div>`
        )
        .join("") || `<p class="equipe-empty">Nenhuma tarefa pendente para este perfil. Tudo em dia.</p>`;
    const bulk = state.mode === "tablet" && tasks.length
      ? `<div class="equipe-bulk"><button class="pms-btn pms-btn--primary" type="button" id="equipe-complete-selected">Concluir selecionados</button></div>`
      : "";
    host.insertAdjacentHTML("beforeend", bulk);
    $$("[data-complete-task]", host).forEach((button) =>
      button.addEventListener("click", () => completeTask(button.dataset.completeTask))
    );
    $$("[data-select-task]", host).forEach((input) =>
      input.addEventListener("change", () => {
        if (input.checked) state.selected.add(input.dataset.selectTask);
        else state.selected.delete(input.dataset.selectTask);
      })
    );
    $("#equipe-complete-selected")?.addEventListener("click", () => {
      if (!state.selected.size) {
        toast("Marque pelo menos um quarto.");
        return;
      }
      const selected = [...state.selected];
      const willNotify = selected.filter((id) => {
        const task = state.store.state.tasks.find((item) => item.id === id);
        return task ? notifiesReception(task) : false;
      }).length;
      selected.forEach((id) => state.store.completeTask(id));
      state.selected.clear();
      render();
      toast(
        willNotify
          ? "Quartos concluídos. Recepção avisada para a vistoria final."
          : "Quartos concluídos. Sem vistoria pendente para estes quartos."
      );
    });
  };

  const renderDone = () => {
    const host = $("#equipe-done-list");
    const tasks = doneToday();
    const card = $("#equipe-done-card");
    if (!host || !card) return;
    card.hidden = !tasks.length;
    $("#equipe-done-count").textContent = `${tasks.length} hoje`;
    host.innerHTML = tasks
      .map(
        (task) => `<div class="equipe-task is-done"><span class="equipe-task__room">${escapeHTML(
          task.room
        )}</span><div class="equipe-task__body"><strong>${escapeHTML(task.task)}</strong><span>Concluída por ${escapeHTML(
          task.assignee || "Equipe"
        )}</span></div></div>`
      )
      .join("");
  };

  const renderMode = () => {
    $$("[data-equipe-mode]").forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.equipeMode === state.mode))
    );
    $("#equipe-phone").hidden = state.mode !== "phone";
    $("#equipe-tablet").hidden = state.mode !== "tablet" || state.tabletUnlocked;
    if (state.mode === "tablet" && state.tabletUnlocked) {
      $("#equipe-tablet").hidden = true;
    }
    $("#equipe-list-title").textContent =
      state.mode === "tablet" ? "Quartos para limpar" : "Minhas tarefas";
  };

  const notifiesReception = (task) => {
    const room = state.store?.state?.rooms.find((item) => String(item.number) === String(task.room));
    return Boolean(
      room &&
        ((room.phase === "cleaning" && task.kind === "limpeza") ||
          (room.phase === "maintenance" && task.kind === "manutencao"))
    );
  };

  const completeTask = (id) => {
    const task = state.store.state.tasks.find((item) => item.id === id);
    if (!task) return;
    const willNotify = notifiesReception(task);
    state.store.completeTask(id);
    render();
    const done =
      task.kind === "limpeza"
        ? `Quarto ${task.room}: limpeza concluída.`
        : task.kind === "manutencao"
          ? `Quarto ${task.room}: manutenção concluída.`
          : `Quarto ${task.room}: ${task.task} concluída.`;
    toast(willNotify ? `${done} Recepção avisada para a vistoria final.` : `${done} Sem vistoria pendente para este quarto.`);
  };

  const render = () => {
    if (!state.store) return;
    renderMode();
    renderProfiles();
    renderList();
    renderDone();
  };

  ready.then(({ tenant }) => {
    state.tenant = tenant;
    state.store = window.HospedeStore.use(tenant);
    try {
      const stored = localStorage.getItem("hospede:demo:staff");
      if (!state.staffId && stored) state.staffId = stored;
    } catch (_error) {
      /* modo privado */
    }
    syncBackLink();
    storeEvents();
    render();
  });

  const storeEvents = () => {
    state.store.subscribe(render);
    state.store.onStorage();
    $$("[data-equipe-mode]").forEach((button) =>
      button.addEventListener("click", () => {
        state.mode = button.dataset.equipeMode;
        if (state.mode === "phone") state.tabletUnlocked = false;
        renderMode();
        render();
      })
    );
    $("#equipe-staff")?.addEventListener("change", (event) => {
      state.staffId = event.target.value;
      const person = (state.store?.state.staff || []).find((item) => item.id === state.staffId);
      const personRole = person && window.Hospede.roleForStaff ? window.Hospede.roleForStaff(person) : "";
      try {
        localStorage.setItem("hospede:demo:staff", state.staffId);
        if (personRole) localStorage.setItem("hospede:demo:role", personRole);
      } catch (_error) {
        /* modo privado */
      }
      syncBackLink();
      state.selected.clear();
      render();
    });
    const unlockTablet = () => {
      const code = String($("#equipe-code").value).trim();
      const person = currentStaff();
      const allowed = state.store?.verifyStaffPin
        ? state.store.verifyStaffPin(person?.id, code)
        : code === "1234";
      if (!allowed) {
        toast("Código inválido. Use o PIN do perfil ou o padrão 1234.");
        $("#equipe-code").focus();
        return;
      }
      state.tabletUnlocked = true;
      renderMode();
      render();
      toast("Tablet liberado. Marque os quartos concluídos.");
    };
    $("#equipe-enter")?.addEventListener("click", unlockTablet);
    $("#equipe-code")?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      unlockTablet();
    });
  };
})();
