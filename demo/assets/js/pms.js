/* PMS do Hotel Consagrado: 80 quartos, operação conectada ao site,
   app, chaves, romarias e manutenção. */

(function () {
  "use strict";

  const { ready, formatBRL, escapeHTML, $, $$, toast } = window.Hospede;

  let store = null;
  let currentTenant = null;

  const STATUS = {
    livre: { label: "Livre", className: "livre" },
    ocupado: { label: "Ocupado", className: "ocupado" },
    vistoria: { label: "Vistoria", className: "vistoria" },
    limpeza: { label: "Limpeza", className: "limpeza" },
    manutencao: { label: "Manutenção", className: "manutencao" }
  };

  const currentStaff = () =>
    (store?.state.staff || []).find((person) => person.id === state.staffId) ||
    (store?.state.staff || []).find((person) => person.role === "Recepção") ||
    null;

  const titles = {
    overview: "Visão geral",
    requests: "Solicitações",
    arrivals: "Chegadas",
    departures: "Partidas",
    tickets: "Chamados",
    map: "Mapa de quartos",
    housekeeping: "Governança",
    rates: "Tarifas",
    fnrh: "FNRH Digital"
  };

  const state = {
    rooms: [],
    arrivals: [],
    tasks: [],
    rates: [],
    channels: [],
    alerts: [],
    roomFilter: "all",
    houseTab: "tasks",
    floorFilter: "all",
    recommendationDone: false,
    activePanel: "overview",
    occupancy: 0,
    adr: 0,
    revpar: 0,
    staffId: "staff-1",
    myTasksOnly: false,
    arrivalsFilter: "all",
    arrivalsSearch: ""
  };

  const statusChip = (status) => {
    const key = String(status || "").toLowerCase();
    if (key.includes("livre")) return `<span class="pms-status pms-status--ok">Livre</span>`;
    if (key.includes("ocupa")) return `<span class="pms-status pms-status--danger">Ocupado</span>`;
    if (key.includes("limpeza")) return `<span class="pms-status pms-status--warn">Limpeza</span>`;
    if (key.includes("manuten")) return `<span class="pms-status pms-status--info">Manutenção</span>`;
    if (key.includes("conclu")) return `<span class="pms-status pms-status--ok">Concluída</span>`;
    if (key.includes("andamento")) return `<span class="pms-status pms-status--info">Em andamento</span>`;
    if (key.includes("atras")) return `<span class="pms-status pms-status--danger">Atrasada</span>`;
    if (key.includes("pendente")) return `<span class="pms-status pms-status--warn">Pendente</span>`;
    return `<span class="pms-status pms-status--warn">${escapeHTML(status)}</span>`;
  };

  const kpi = (value, label, trend, down = false) =>
    `<div class="pms-card kpi"><strong>${value}</strong><span>${label}</span>${
      trend ? `<small class="${down ? "is-down" : ""}">${trend}</small>` : ""
    }</div>`;

  const roomStatusClass = (status) => STATUS[status]?.className || "livre";

  const syncFromStore = () => {
    if (!store) return;
    state.rooms = store.state.rooms;
    state.tasks = store.state.tasks;
    state.rates = store.state.rates || [];
    state.arrivals = store.state.reservations
      .filter(
        (reservation) =>
          ["confirmed", "pre-checkin", "in-house"].includes(reservation.status) &&
          reservation.arrivalListed !== false
      )
      .sort((a, b) => String(a.arrivalTime || "").localeCompare(String(b.arrivalTime || "")))
      .map((reservation) => ({
        id: reservation.id,
        code: reservation.code,
        name: reservation.guest.name,
        room: reservation.room,
        time: reservation.arrivalTime || "agora",
        pax: reservation.pax,
        channel: reservation.channel,
        balance: reservation.balance,
        status:
          reservation.status === "in-house"
            ? "Checked in"
            : reservation.status === "pre-checkin"
              ? "Pré-check-in"
              : "Aguardando"
      }));
    const occupied = state.rooms.filter((room) => room.status === "ocupado").length;
    state.occupancy = state.rooms.length ? Math.round((occupied / state.rooms.length) * 100) : 0;
  };

  const renderKpis = () => {
    const remaining = state.arrivals.filter((arrival) => arrival.status !== "Checked in").length;
    const occupied = state.rooms.filter((room) => room.status === "ocupado").length;
    $("#pms-kpis").innerHTML =
      kpi(`${state.occupancy}%`, "Ocupação", `${occupied} de ${state.rooms.length} quartos`) +
      kpi(formatBRL(state.adr), "ADR", "média das últimas 7 diárias") +
      kpi(formatBRL(state.revpar), "RevPAR", "+6,1% vs. mês anterior") +
      kpi(`${remaining}`, "Chegadas pendentes", `de ${state.arrivals.length} previstas`);
  };

  const renderAlerts = () => {
    const extra = [];
    if (store) {
      const keys = store.keyStats();
      if (keys.overdue) {
        extra.push({
          type: "danger",
          title: "Chaves em atraso",
          text: `${keys.overdue} chave manual fora do quadro. Abra Chaves para conferir.`
        });
      }
      const leads = store.state.groups.filter((group) => group.status === "Solicitação").length;
      if (leads) {
        extra.push({
          type: "warning",
          title: "Novo pedido de grupo",
          text: `${leads} solicitação de romaria aguardando resposta da recepção.`
        });
      }
      const quotes = store.state.engineering.quotes.filter((quote) => quote.status === "received").length;
      if (quotes) {
        extra.push({
          type: "info",
          title: "Orçamentos aguardando análise",
          text: `${quotes} orçamento(s) de manutenção para comparar e aprovar.`
        });
      }
    }
    const alerts = [...extra, ...state.alerts];
    $("#alerts-count").textContent = `${alerts.length} alertas`;
    $("#alerts-list").innerHTML = alerts
      .map(
        (alert) =>
          `<div class="alert alert--${String(alert.type || "info").replace(/[^a-z-]/g, "")}"><span class="alert__bar" aria-hidden="true"></span><div><strong>${escapeHTML(
            alert.title
          )}</strong><span>${escapeHTML(alert.text)}</span></div></div>`
      )
      .join("");
  };

  const arrivalRow = (arrival) => {
    const checked = arrival.status === "Checked in";
    const pre = arrival.status === "Pré-check-in";
    return `<div class="pms-row" data-arrival-id="${escapeHTML(arrival.id)}" tabindex="-1">
      <div><strong>${escapeHTML(arrival.name)}</strong><small>Quarto ${escapeHTML(arrival.room)} · ${
      arrival.pax
    } hóspede${arrival.pax > 1 ? "s" : ""}</small></div>
      <div><strong>${escapeHTML(arrival.time)}</strong><small>${escapeHTML(arrival.channel)} · ${escapeHTML(
      arrival.code
    )}</small></div>
      <div>${
        arrival.balance
          ? `<strong>${formatBRL(arrival.balance)}</strong><small>em aberto</small>`
          : `<strong>Pago</strong><small>sem saldo</small>`
      }</div>
      <div>${
        checked
          ? `<span class="pms-status pms-status--ok">Checked in</span>`
          : pre
            ? `<span class="pms-status pms-status--info">Pré-check-in</span>`
            : `<span class="pms-status pms-status--warn">Aguardando</span>`
      }</div>
      <div class="pms-row__actions">${
        checked
          ? `<button class="pms-btn" type="button" disabled>Concluído</button>`
          : `<button class="pms-btn pms-btn--primary" type="button" data-checkin="${escapeHTML(
              arrival.id
            )}">Check-in</button>`
      }</div>
    </div>`;
  };

  const ARRIVAL_FILTERS = [
    ["all", "Todos"],
    ["pending", "Pendentes"],
    ["pre", "Pré-check-in"],
    ["checked", "No hotel"],
    ["balance", "Com saldo"],
    ["ready", "Quarto pronto"]
  ];

  const normalizeText = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const arrivalRoom = (arrival) =>
    state.rooms.find((room) => String(room.number) === String(arrival.room)) || null;

  const arrivalMatchesFilter = (arrival, filter) => {
    const room = arrivalRoom(arrival);
    if (filter === "pending") return arrival.status !== "Checked in";
    if (filter === "pre") return arrival.status === "Pré-check-in";
    if (filter === "checked") return arrival.status === "Checked in";
    if (filter === "balance") return Number(arrival.balance) > 0;
    if (filter === "ready") return room?.status === "livre" && arrival.status !== "Checked in";
    return true;
  };

  const arrivalMatches = (arrival) => {
    const query = normalizeText(state.arrivalsSearch);
    if (query) {
      const haystack = normalizeText(`${arrival.name} ${arrival.room} ${arrival.code} ${arrival.channel}`);
      if (!haystack.includes(query)) return false;
    }
    return arrivalMatchesFilter(arrival, state.arrivalsFilter);
  };

  const visibleArrivals = () => state.arrivals.filter(arrivalMatches);

  const arrivalCounts = () =>
    ARRIVAL_FILTERS.reduce((result, [value]) => {
      result[value] =
        value === "all"
          ? state.arrivals.length
          : state.arrivals.filter((arrival) => arrivalMatchesFilter(arrival, value)).length;
      return result;
    }, {});

  const renderArrivalFilters = () => {
    const host = $("#arrivals-filters");
    if (!host) return;
    const counts = arrivalCounts();
    host.innerHTML = ARRIVAL_FILTERS.map(
      ([value, label]) =>
        `<button type="button" class="room-filter" data-arrival-filter="${value}" aria-pressed="${
          state.arrivalsFilter === value
        }">${label}${counts[value] ? `<small>${counts[value]}</small>` : ""}</button>`
    ).join("");
    $$("[data-arrival-filter]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.arrivalsFilter = button.dataset.arrivalFilter;
        renderArrivals();
      })
    );
  };

  const renderArrivals = () => {
    const visible = visibleArrivals();
    const remaining = state.arrivals.filter((arrival) => arrival.status !== "Checked in").length;
    $("#arrivals-count").textContent = `${remaining} pendentes`;
    $("#arrivals-total").textContent =
      visible.length === state.arrivals.length
        ? `${state.arrivals.length} previstas`
        : `${visible.length} de ${state.arrivals.length}`;
    $("#arrivals-preview").innerHTML = state.arrivals.slice(0, 6).map(arrivalRow).join("");
    $("#arrivals-table").innerHTML =
      visible.map(arrivalRow).join("") || `<p class="pms-empty">Nenhuma chegada para este filtro.</p>`;
    renderArrivalFilters();
    $$("#arrivals-preview [data-checkin], #arrivals-table [data-checkin]").forEach((button) =>
      button.addEventListener("click", () => {
        const reservation = state.arrivals.find((arrival) => arrival.id === button.dataset.checkin);
        if (!reservation) return;
        const result = store.checkIn(reservation.id);
        if (!result) {
          toast(
            store.lastCheckinError === "billing"
              ? "Check-in bloqueado: o pagamento do grupo ainda está pendente."
              : store.lastCheckinError === "room"
                ? "Check-in bloqueado: o quarto ainda não está livre. Conclua vistoria e limpeza."
                : "Check-in bloqueado: confira quarto e reserva."
          );
          return;
        }
        syncFromStore();
        renderAll();
        if (result.balanceOpen) {
          toast(
            `${reservation.name} fez check-in no quarto ${reservation.room}. Saldo de ${formatBRL(
              result.balance
            )} segue no folio.`
          );
        } else {
          toast(`${reservation.name} fez check-in no quarto ${reservation.room}.`);
        }
      })
    );
  };

  const channelBars = (selector) => {
    const max = Math.max(...state.channels.map((channel) => channel.value), 1);
    $(selector).innerHTML = state.channels
      .map(
        (channel) =>
          `<div class="channel-bar"><div class="channel-bar__top"><span>${escapeHTML(
            channel.name
          )}</span><span class="channel-bar__value">${channel.value}%</span></div><div class="channel-bar__track"><div class="channel-bar__fill" style="width:${
            (channel.value / max) * 100
          }%"></div></div></div>`
      )
      .join("");
  };

  const tipTime = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
  };

  const roomTip = (room) => {
    if (!room.lastCheckout) return "";
    const checkout = `Check-out ${tipTime(room.lastCheckout.at)} · ${room.lastCheckout.guest}`;
    if (room.phase === "checkout-inspection") return `${checkout}\nAguardando vistoria da recepção`;
    if (room.phase === "final-inspection") return `${checkout}\nVistoria final pendente`;
    if (room.phase === "cleaning") return `${checkout}\nEm limpeza`;
    if (room.phase === "maintenance") return `${checkout}\nEm manutenção`;
    if (room.phase === "ready") return `Livre desde ${tipTime(room.readyAt)}\nÚltimo check-out ${tipTime(room.lastCheckout.at)} · ${room.lastCheckout.guest}`;
    return checkout;
  };

  const roomPhaseLabel = (phase) =>
    ({
      occupied: "Ocupado",
      cleaning: "Em limpeza",
      "checkout-inspection": "Vistoria de check-out",
      "final-inspection": "Vistoria final",
      maintenance: "Em manutenção",
      ready: "Livre e pronto"
    })[phase] || phase || "—";

  const ROOM_STATUS_OPTIONS = [
    ["livre", "Livre", "Pronto para venda"],
    ["ocupado", "Ocupado", "Hóspede no quarto"],
    ["vistoria", "Vistoria", "Check-out em conferência"],
    ["limpeza", "Limpeza", "Camareira em ação"],
    ["manutencao", "Manutenção", "Fora de venda"]
  ];

  const roomDialog = { room: null, pending: "" };

  const updateRoomDialogState = () => {
    const { room, pending } = roomDialog;
    if (!room) return;
    const leavingWithGuest = room.status === "ocupado" && pending !== "ocupado";
    const warning = $("#room-dialog-warning");
    const wrap = $("#room-dialog-confirm-wrap");
    const confirm = $("#room-dialog-confirm");
    if (warning) {
      warning.hidden = !leavingWithGuest;
      warning.textContent = leavingWithGuest
        ? "Este quarto está ocupado. Mudar a situação tira o hóspede do quarto, revoga as chaves ativas e volta a reserva para aguardando check-in. Use Partidas para concluir o check-out."
        : "";
    }
    if (wrap) wrap.hidden = !leavingWithGuest;
    if (confirm && !leavingWithGuest) confirm.checked = false;
    const save = $("#room-dialog-save");
    if (save) save.disabled = pending === room.status || (leavingWithGuest && !confirm?.checked);
    $$("#room-dialog-options [data-room-status]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.roomStatus === pending));
    });
  };

  const openRoomDialog = (room) => {
    const dialog = $("#room-dialog");
    if (!dialog || !room) return;
    roomDialog.room = room;
    roomDialog.pending = room.status;
    const title = $("#room-dialog-title");
    if (title) title.textContent = `Quarto ${room.number}`;
    const facts = $("#room-dialog-facts");
    if (facts) {
      const checkout = room.lastCheckout
        ? `Check-out ${tipTime(room.lastCheckout.at)} · ${room.lastCheckout.guest}`
        : "Sem check-out recente";
      facts.innerHTML = `
        <div><dt>Tipo</dt><dd>${escapeHTML(room.type)}</dd></div>
        <div><dt>Andar</dt><dd>${escapeHTML(String(room.floor))}º</dd></div>
        <div><dt>Hóspede</dt><dd>${escapeHTML(room.guest || "Nenhum")}</dd></div>
        <div><dt>Situação</dt><dd>${escapeHTML(STATUS[room.status]?.label || room.status)}</dd></div>
        <div><dt>Último movimento</dt><dd>${escapeHTML(checkout)}</dd></div>
        <div><dt>Governança</dt><dd>${escapeHTML(roomPhaseLabel(room.phase))}</dd></div>`;
    }
    const options = $("#room-dialog-options");
    if (options) {
      options.innerHTML = ROOM_STATUS_OPTIONS.map(
        ([value, label, hint]) =>
          `<button type="button" data-room-status="${value}" aria-pressed="${room.status === value}"><strong>${label}</strong><small>${hint}</small></button>`
      ).join("");
      $$("[data-room-status]", options).forEach((button) =>
        button.addEventListener("click", () => {
          roomDialog.pending = button.dataset.roomStatus;
          updateRoomDialogState();
        })
      );
    }
    const confirm = $("#room-dialog-confirm");
    if (confirm) confirm.checked = false;
    updateRoomDialogState();
    if (!dialog.open) dialog.showModal();
  };

  const saveRoomDialog = () => {
    const { room, pending } = roomDialog;
    if (!room || !pending) return;
    const dialog = $("#room-dialog");
    if (pending === room.status) {
      dialog?.close();
      return;
    }
    const confirm = $("#room-dialog-confirm");
    if (room.status === "ocupado" && pending !== "ocupado" && !confirm?.checked) return;
    const updated = store.setRoomStatus(room.number, pending);
    if (!updated) {
      toast("Não foi possível alterar a situação do quarto.");
      return;
    }
    syncFromStore();
    renderAll();
    dialog?.close();
    toast(`Quarto ${room.number}: ${STATUS[pending]?.label || pending}.`);
  };

  const roomCell = (room) => {
    const statusLabel = STATUS[room.status]?.label || room.status;
    const guestLabel = room.guest ? `, ${room.guest}` : "";
    return `<button class="room-cell room-cell--${roomStatusClass(room.status)}" type="button" data-room="${escapeHTML(
      room.number
    )}" data-tip="${escapeHTML(roomTip(room))}" aria-label="Quarto ${escapeHTML(room.number)}, ${escapeHTML(room.type)}${escapeHTML(
      guestLabel
    )}, ${escapeHTML(statusLabel)}. Clique para alterar.">
    <span class="room-cell__num">${escapeHTML(room.number)}</span>
    <span class="room-cell__type">${escapeHTML(room.type)}</span>
    ${
      room.guest
        ? `<span class="room-cell__guest">${escapeHTML(room.guest)}</span>`
        : `<span class="room-cell__guest">${STATUS[room.status]?.label || ""}</span>`
    }
  </button>`;
  };

  const renderQuickMap = () => {
    const host = $("#room-map-mini");
    if (!host) return;
    const counts = state.rooms.reduce((result, room) => {
      result[room.status] = (result[room.status] || 0) + 1;
      return result;
    }, {});
    const chips = [
      ["livre", "Livres"],
      ["ocupado", "Ocupados"],
      ["vistoria", "Vistoria"],
      ["limpeza", "Limpeza"],
      ["manutencao", "Manutenção"]
    ]
      .map(
        ([status, label]) =>
          `<button class="quick-chip quick-chip--${status}" type="button" data-quick-status="${status}"><strong>${
            counts[status] || 0
          }</strong><span>${label}</span></button>`
      )
      .join("");
    const attention = state.rooms
      .filter((room) => ["vistoria", "limpeza", "manutencao"].includes(room.status))
      .sort((a, b) => String(a.number).localeCompare(String(b.number), "pt-BR", { numeric: true }))
      .slice(0, 4);
    host.innerHTML = `<div class="quick-map__chips">${chips}</div>
      <div class="quick-map__head"><span>Atenção agora</span><button type="button" data-quick-all>Mapa completo</button></div>
      <div class="quick-map__list">${
      attention.length
        ? attention
            .map(
              (room) => `<button class="quick-room quick-room--${room.status}" type="button" data-quick-room="${escapeHTML(
                room.number
              )}"><strong>${escapeHTML(room.number)}</strong><span>${escapeHTML(
                STATUS[room.status]?.label || room.status
              )}</span><small>${escapeHTML(room.guest || "sem hóspede")}</small></button>`
            )
            .join("")
        : `<p class="quick-map__empty">Nenhum quarto em vistoria, limpeza ou manutenção.</p>`
    }</div>`;
    $$("[data-quick-status]", host).forEach((button) =>
      button.addEventListener("click", () => {
        state.roomFilter = button.dataset.quickStatus;
        switchPanel("map");
        renderMap();
      })
    );
    $("[data-quick-all]", host)?.addEventListener("click", () => {
      state.roomFilter = "all";
      state.floorFilter = "all";
      switchPanel("map");
      renderMap();
    });
    $$("[data-quick-room]", host).forEach((button) =>
      button.addEventListener("click", () => focusRoom(button.dataset.quickRoom))
    );
  };

  const renderMap = () => {
    const floors = [...new Set(state.rooms.map((room) => room.floor))].sort((a, b) => a - b);
    const byFloor =
      state.floorFilter === "all" ? state.rooms : state.rooms.filter((room) => room.floor === Number(state.floorFilter));
    const visible = state.roomFilter === "all" ? byFloor : byFloor.filter((room) => room.status === state.roomFilter);
    $("#map-summary").textContent = `${visible.length} de ${state.rooms.length} quartos`;
    $("#map-count").textContent = `${state.rooms.filter((room) => room.status === "livre").length} livres`;
    $("#room-filters").innerHTML = ["all", "livre", "ocupado", "vistoria", "limpeza", "manutencao"]
      .map((status) => {
        const label = status === "all" ? "Todos" : STATUS[status].label;
        return `<button class="room-filter" type="button" data-filter="${status}" aria-pressed="${
          state.roomFilter === status
        }">${label}</button>`;
      })
      .join("");
    $("#floor-filters").innerHTML = ["all", ...floors]
      .map((floor) => {
        const label = floor === "all" ? "Todos os andares" : `${floor}º andar`;
        return `<button class="room-filter" type="button" data-floor="${floor}" aria-pressed="${
          String(state.floorFilter) === String(floor)
        }">${label}</button>`;
      })
      .join("");
    $("#room-map").innerHTML = visible.map(roomCell).join("");
    renderQuickMap();
    $$("[data-filter]").forEach((button) =>
      button.addEventListener("click", () => {
        state.roomFilter = button.dataset.filter;
        renderMap();
      })
    );
    $$("[data-floor]").forEach((button) =>
      button.addEventListener("click", () => {
        state.floorFilter = button.dataset.floor;
        renderMap();
      })
    );
    $$("#room-map [data-room]").forEach((button) =>
      button.addEventListener("click", () => {
        const room = state.rooms.find((item) => item.number === button.dataset.room);
        if (room) openRoomDialog(room);
      })
    );
    $$("#room-map-mini [data-room]").forEach((button) =>
      button.addEventListener("click", () => {
        switchPanel("map");
      })
    );
    const tooltip = $("#room-tooltip");
    let tipTimer = null;
    const hideTip = () => {
      if (tipTimer) clearTimeout(tipTimer);
      tipTimer = null;
      if (tooltip) tooltip.hidden = true;
    };
    const showTip = (button) => {
      if (!tooltip || !button.dataset.tip) return;
      const rect = button.getBoundingClientRect();
      tooltip.textContent = button.dataset.tip;
      tooltip.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
      tooltip.style.top = `${Math.round(rect.top - 8)}px`;
      tooltip.hidden = false;
    };
    $$("#room-map [data-room]").forEach((button) => {
      button.addEventListener("mouseenter", () => {
        if (tipTimer) clearTimeout(tipTimer);
        tipTimer = window.setTimeout(() => showTip(button), 700);
      });
      button.addEventListener("mouseleave", hideTip);
      button.addEventListener("focus", () => showTip(button));
      button.addEventListener("blur", hideTip);
      button.addEventListener("click", hideTip);
    });
    window.addEventListener("scroll", hideTip, { passive: true });
  };

  const renderTasks = () => {
    const visibleTasks = state.myTasksOnly
      ? state.tasks.filter((task) => task.assigneeId === state.staffId)
      : state.tasks;
    const pending = visibleTasks.filter((task) => task.status !== "Concluída").length;
    $("#tasks-summary").textContent = `${pending} pendentes`;
    const toggle = $("#my-tasks-toggle");
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(state.myTasksOnly));
      toggle.textContent = state.myTasksOnly ? "Ver todas" : "Minhas tarefas";
    }
    const note = $("#my-tasks-note");
    if (note) note.textContent = state.myTasksOnly ? "filtradas para você" : "";
    const team = (store?.state.staff || [])
      .filter((person) => person.status === "Ativo" && person.role !== "Diretoria")
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const focusedTask = document.activeElement?.dataset?.taskAssign || "";
    const taskRows = visibleTasks
      .slice(0, 18)
      .map((task) => {
        const done = task.status === "Concluída";
        const manual = task.assignedBy === "manual" && team.some((person) => person.id === task.assigneeId);
        const options = [
          `<option value="auto"${manual ? "" : " selected"}>Automático${
            task.assignee ? ` · ${escapeHTML(task.assignee)}` : ""
          }</option>`,
          ...team.map(
            (person) =>
              `<option value="${escapeHTML(person.id)}"${
                manual && task.assigneeId === person.id ? " selected" : ""
              }>${escapeHTML(person.name)} · ${escapeHTML(person.role)}</option>`
          )
        ].join("");
        return `<div class="pms-row pms-row--housekeeping">
          <div><strong>${escapeHTML(task.room)}</strong><small>quarto</small></div>
          <div class="pms-task">
            <strong>${escapeHTML(task.task)}</strong>
            <small>${escapeHTML(task.source || "PMS")}${
              done ? ` · ${escapeHTML(task.assignee)}` : ""
            }</small>
            ${
              done
                ? ""
                : `<div class="task-delegate"><label for="task-assign-${escapeHTML(
                    task.id
                  )}">Delegar para</label><select class="select" id="task-assign-${escapeHTML(
                    task.id
                  )}" data-task-assign="${escapeHTML(task.id)}">${options}</select></div>`
            }
          </div>
          <div>${statusChip(task.status)}</div>
          <div><strong>${escapeHTML(task.priority)}</strong><small>prioridade</small></div>
          <div class="pms-row__actions">${
            done
              ? `<button class="pms-btn" type="button" disabled>Concluída</button>`
              : `<button class="pms-btn pms-btn--primary" type="button" data-task="${escapeHTML(
                  task.id
                )}">Concluir</button>`
          }</div>
        </div>`;
      })
      .join("");
    $("#tasks-list").innerHTML =
      taskRows ||
      `<p class="pms-empty">${
        state.myTasksOnly ? "Nenhuma tarefa designada para você." : "Nenhuma tarefa de governança registrada."
      }</p>`;
    $$("[data-task]").forEach((button) =>
      button.addEventListener("click", () => {
        const task = state.tasks.find((item) => item.id === button.dataset.task);
        if (!task) return;
        store.completeTask(task.id);
        syncFromStore();
        renderAll();
        toast(`Tarefa do quarto ${task.room} concluída.`);
      })
    );
    $$("[data-task-assign]").forEach((select) =>
      select.addEventListener("change", () => {
        const id = select.dataset.taskAssign;
        const updated = store.assignTask(id, select.value);
        if (!updated) {
          toast("Não foi possível delegar. Escolha uma pessoa ativa da equipe.");
          renderAll();
          return;
        }
        toast(
          select.value === "auto"
            ? `Tarefa do quarto ${updated.room} voltou para a delegação automática (${updated.assignee}).`
            : `Tarefa do quarto ${updated.room} delegada para ${updated.assignee}.`
        );
        requestAnimationFrame(() =>
          document.querySelector(`[data-task-assign="${id}"]`)?.focus({ preventScroll: true })
        );
      })
    );
    if (focusedTask) {
      document.querySelector(`[data-task-assign="${focusedTask}"]`)?.focus({ preventScroll: true });
    }
  };

  const renderTeam = () => {
    const team = store?.state.staff || [];
    const active = team.filter((person) => person.status === "Ativo").length;
    $("#team-summary").textContent = `${team.length} pessoas · ${active} ativas`;
    $("#team-table").innerHTML =
      team
        .map(
          (person) => `<tr>
            <td><strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.email || "")}</small></td>
            <td>${escapeHTML(person.role)}</td>
            <td>${escapeHTML(person.shift)}</td>
            <td>${escapeHTML(person.phone || "—")}</td>
            <td><span class="pms-status ${
              person.status === "Ativo" ? "pms-status--ok" : person.status === "Desligado" ? "pms-status--danger" : "pms-status--warn"
            }">${escapeHTML(person.status)}</span></td>
            <td><div class="pms-team-actions"><button type="button" data-edit-staff="${escapeHTML(
              person.id
            )}">Editar</button><button type="button" data-remove-staff="${escapeHTML(person.id)}">Remover</button></div></td>
          </tr>`
        )
        .join("") || `<tr><td colspan="6"><p class="small">Nenhuma pessoa cadastrada.</p></td></tr>`;
  };

  const setHouseTab = (tab) => {
    state.houseTab = tab;
    $$("[data-house-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.houseTab === tab)));
    $("#house-tasks-view").hidden = tab !== "tasks";
    $("#house-team-view").hidden = tab !== "team";
    if (tab === "team") renderTeam();
  };

  const renderRates = () => {
    const rates = state.rates || [];
    const grid = $("#rate-grid");
    const label = $("#rate-range-label");
    if (label) {
      label.textContent = rates.length
        ? `${rates.length} data${rates.length === 1 ? "" : "s"} com tarifa`
        : "Sem tarifas";
    }
    if (!rates.length) {
      if (grid) {
        grid.innerHTML = `<p class="pms-empty">Nenhuma tarifa cadastrada. Use "Nova tarifa" para definir o primeiro dia.</p>`;
      }
      const emptyRec = $("#recommendation");
      if (emptyRec && !state.recommendationDone) {
        emptyRec.innerHTML = `<strong>Sem recomendação por enquanto</strong><span>Cadastre tarifas para receber sugestões de preço.</span>`;
      }
      return;
    }
    if (grid) {
      grid.innerHTML = rates
        .map((rate) => {
          const occupancy = Math.max(0, Math.min(100, Number(rate.occupancy) || 0));
          return `<div class="rate-cell${occupancy >= 90 ? " is-hot" : ""}">
          <span>${escapeHTML(rate.weekday)} · ${escapeHTML(rate.date)}</span>
          <strong>${formatBRL(rate.rate)}</strong>
          <span>${occupancy}% ocup.</span>
        </div>`;
        })
        .join("");
    }
    if (state.recommendationDone) return;
    const saturday = rates.find((rate) => rate.weekday === "Sáb") || rates[1] || rates[0];
    const rec = $("#recommendation");
    if (!rec || !saturday) return;
    const saturdayOccupancy = Math.max(0, Math.min(100, Number(saturday.occupancy) || 0));
    rec.innerHTML = `<strong>Aumentar a tarifa de sábado em 8%</strong><span>Ocupação prevista de ${saturdayOccupancy}% e ritmo de reservas acima da média. Nova tarifa: ${formatBRL(
      Math.round(saturday.rate * 1.08)
    )}.</span><div class="recommendation__actions"><button class="pms-btn pms-btn--primary" type="button" id="apply-rate">Aplicar</button><button class="pms-btn" type="button" id="reject-rate">Rejeitar</button></div>`;
    $("#apply-rate")?.addEventListener("click", () => {
      const target = rates.find((rate) => rate.date === saturday.date) || saturday;
      const nextRate = Math.round(target.rate * 1.08);
      const nextOccupancy = Math.min(98, Math.max(0, Number(target.occupancy) || 0) + 2);
      state.recommendationDone = true;
      const saved = store.saveRate({ date: target.date, rate: nextRate, occupancy: nextOccupancy });
      if (saved?.error) {
        state.recommendationDone = false;
        toast(saved.error);
        renderRates();
        return;
      }
      rec.innerHTML = `<strong>Tarifa de sábado atualizada</strong><span>Nova tarifa: ${formatBRL(
        nextRate
      )} · ocupação prevista de ${nextOccupancy}%.</span>`;
      toast(`Tarifa de sábado atualizada para ${formatBRL(nextRate)}.`);
    });
    $("#reject-rate")?.addEventListener("click", () => {
      state.recommendationDone = true;
      rec.innerHTML = `<strong>Recomendação recusada.</strong><span>A tarifa foi mantida. A decisão fica registrada na trilha de auditoria.</span>`;
      toast("Recomendação recusada e registrada.");
    });
  };

  const renderFnrh = () => {
    const settings = store.state.fnrhSettings || {};
    const summary = $("#fnrh-settings-summary");
    if (summary) {
      summary.textContent = `Responsável: ${settings.responsible || "não definido"} · ${
        settings.email || "sem e-mail"
      } · ${settings.autoSend ? "envio automático ativo" : "envio manual"}`;
    }
    const relevant = store.state.reservations.filter((reservation) =>
      ["in-house", "confirmed", "pre-checkin"].includes(reservation.status)
    );
    const pending = store.fnrhPending();
    const sent = relevant.length - pending.length;
    $("#fnrh-mini").innerHTML = `<div class="pms-row"><div><strong>${sent} de ${relevant.length} transmitidos</strong><small>API 2.4.2</small></div><div>${
      pending.length
        ? `<span class="pms-status pms-status--warn">${pending.length} pendente${
            pending.length === 1 ? "" : "s"
          }</span>`
        : `<span class="pms-status pms-status--ok">Em dia</span>`
    }</div><div class="pms-row__actions"><button class="pms-btn" type="button" data-panel-link="fnrh">Abrir</button></div></div>`;
    $("#fnrh-numbers").innerHTML = `<div class="fnrh-number"><strong>${sent}</strong><span>Transmitidas</span></div><div class="fnrh-number"><strong>${
      pending.length
    }</strong><span>Pendentes</span></div><div class="fnrh-number"><strong>${
      relevant.length
    }</strong><span>Total de hóspedes</span></div>`;
    $("#fnrh-pending-count").textContent = `${pending.length} pendente${pending.length === 1 ? "" : "s"}`;
    $("#fnrh-pending").innerHTML = pending.length
      ? pending
          .slice(0, 12)
          .map(
            (reservation) =>
              `<div class="pms-row"><div><strong>${escapeHTML(reservation.guest.name)}</strong><small>Quarto ${escapeHTML(
                reservation.room
              )} · ${escapeHTML(reservation.roomType)}</small></div><div><strong>Documento</strong><small>pendente</small></div><div><span class="pms-status pms-status--warn">Aguardando</span></div><div class="pms-row__actions"><span class="small">${
                escapeHTML(reservation.channel)
              }</span></div></div>`
          )
          .join("")
      : `<p class="small">Nenhuma pendência de transmissão. Todas as fichas do dia foram aceitas.</p>`;
    $("#fnrh-send").disabled = pending.length === 0;
    $$("[data-panel-link]").forEach((button) => button.addEventListener("click", () => switchPanel(button.dataset.panelLink)));
  };

  const renderEvents = () => {
    if (!store) return;
    const keys = store.keyStats();
    $("#pms-keys").innerHTML = `<span><strong>${keys.guest}</strong> chaves com hóspedes</span><span><strong>${
      keys.reception
    }</strong> na recepção</span><span class="${keys.overdue ? "is-alert" : ""}"><strong>${
      keys.overdue
    }</strong> em atraso</span><span><strong>${keys.digital}</strong> digitais ativas</span>`;
    const events = store.state.events.slice(0, 7);
    $("#pms-events-count").textContent = `${store.state.events.length} eventos`;
    $("#pms-events").innerHTML = events
      .map((event) => {
        const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(event.at));
        return `<div class="pms-event"><span class="pms-event__time">${time}</span><span class="pms-event__module">${escapeHTML(
          store.moduleLabel(event.module)
        )}</span><span class="pms-event__body"><strong>${escapeHTML(event.title)}</strong><small>${escapeHTML(
          event.detail
        )}</small></span><span class="pms-event__code">${escapeHTML(event.code || "")}</span></div>`;
      })
      .join("");
  };

  const renderNotifications = () => {
    const banner = $("#my-tasks-banner");
    const staff = currentStaff();
    if (!banner || !staff) return;
    const assigned = state.tasks.filter(
      (task) => task.assigneeId === staff.id && task.status !== "Concluída"
    );
    const unread = (store.notificationsFor(staff.id) || []).filter((item) => !item.read);
    if (!assigned.length && !unread.length) {
      banner.hidden = true;
      banner.innerHTML = "";
      return;
    }
    banner.hidden = false;
    banner.innerHTML = `<div><strong>${escapeHTML(staff.name)}, ${assigned.length} tarefa(s) designada(s)</strong>${
      unread.length
        ? `<button class="pms-notice__link" type="button" id="open-next-notification">${unread.length} nova(s): ${escapeHTML(
            `${unread[0].title} - ${unread[0].body}`
          )}</button>`
        : `<span>Nenhuma notificação nova.</span>`
    }</div>${
      unread.length
        ? `<div class="pms-notice__actions"><button class="pms-btn" type="button" id="open-notifications">Abrir</button><button class="pms-btn" type="button" id="mark-notifications">Marcar como lidas</button></div>`
        : ""
    }`;
    const openNotification = () => {
      const event = new CustomEvent("hospede:open-notification", {
        detail: { id: unread[0].id },
        cancelable: true
      });
      document.dispatchEvent(event);
      if (!event.defaultPrevented) $("#tickets-notifications")?.click();
    };
    $("#open-next-notification")?.addEventListener("click", openNotification);
    $("#open-notifications")?.addEventListener("click", () => {
      const dialog = $("#notifications-dialog");
      if (dialog && !dialog.open) $("#tickets-notifications")?.click();
    });
    $("#mark-notifications")?.addEventListener("click", () => {
      store.markAllNotificationsRead(staff.id);
      renderAll();
    });
  };

  const renderHotelCard = () => {
    if (!store) return;
    const hotel = store.state.hotel || {};
    const roomCount = (store.state.rooms || []).length;
    const place = [hotel.city, hotel.state].filter(Boolean).join(", ");
    $$("[data-property-info]").forEach((el) => {
      el.textContent = `${roomCount} quarto${roomCount === 1 ? "" : "s"}${place ? ` · ${place}` : ""}`;
    });
    $$("[data-property-note]").forEach((el) => {
      el.textContent = `${hotel.name || "Hotel"} · dados salvos neste navegador`;
    });
    $$("[data-brand-name]").forEach((el) => {
      if (hotel.name) el.textContent = hotel.name;
    });
  };

  const renderCategoryList = () => {
    const host = $("#request-categories-list");
    if (!host || !store) return;
    const categories = store.state.requestCategories || [];
    host.innerHTML = categories.length
      ? categories
          .map(
            (category) =>
              `<div class="pms-cat-row"><div><strong>${escapeHTML(category.name)}</strong><small>${escapeHTML(
                category.team
              )} · SLA ${escapeHTML(category.sla || "-")}</small></div><button class="pms-btn" type="button" data-remove-category="${escapeHTML(
                category.id
              )}" aria-label="Remover categoria ${escapeHTML(category.name)}">Remover</button></div>`
          )
          .join("")
      : `<p class="small">Nenhuma categoria cadastrada.</p>`;
    $$("[data-remove-category]", host).forEach((button) =>
      button.addEventListener("click", () => {
        const result = store.removeRequestCategory(button.dataset.removeCategory);
        if (result?.error) {
          toast(result.error);
          return;
        }
        toast("Categoria removida.");
      })
    );
  };

  const renderAll = () => {
    renderHotelCard();
    renderKpis();
    renderAlerts();
    renderArrivals();
    renderMap();
    renderTasks();
    renderNotifications();
    renderTeam();
    renderRates();
    renderFnrh();
    renderEvents();
    renderCategoryList();
  };

  const animateChannels = (selector) => {
    const host = $(selector);
    if (!host) return;
    window.Hospede.animateBars($$(`${selector} .channel-bar__fill`), "width", 700, 55);
    window.Hospede.animateNumbers($$(`${selector} .channel-bar__value`), 600);
  };

  const animatePanelNumbers = (panel) => {
    if (panel === "overview") {
      window.Hospede.animateNumbers($$("#pms-kpis .kpi strong"));
      animateChannels("#channel-bars");
    }
    if (panel === "rates") {
      window.Hospede.animateNumbers($$("#rate-grid .rate-cell strong"));
      animateChannels("#channel-bars-2");
    }
  };

  const syncPmsNav = () => {
    const nav = $(".pms-nav");
    if (!nav) return;
    const scrollable = nav.scrollWidth > nav.clientWidth + 2;
    nav.classList.toggle("is-scrollable", scrollable);
    nav.classList.toggle("is-at-end", scrollable && nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 2);
  };

  const revealPanelTab = (panel) => {
    const nav = $(".pms-nav");
    const button = nav?.querySelector(`[data-panel="${panel}"]`);
    if (!nav || !button || window.matchMedia("(min-width: 981px)").matches) return;
    const navRect = nav.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const target = nav.scrollLeft + (buttonRect.left - navRect.left) - (nav.clientWidth - button.offsetWidth) / 2;
    nav.scrollTo({
      left: Math.max(0, target),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
  };

  const switchPanel = (panel) => {
    state.activePanel = panel;
    $$("[data-panel]").forEach((button) => button.setAttribute("aria-current", String(button.dataset.panel === panel)));
    $$(".pms-panel").forEach((section) => section.classList.toggle("is-active", section.id === `panel-${panel}`));
    $("#pms-title").textContent = titles[panel] || "Visão geral";
    const content = $(".pms-content");
    if (content) content.scrollTop = 0;
    if (panel === "map") renderMap();
    if (panel === "fnrh") renderFnrh();
    requestAnimationFrame(() => {
      animatePanelNumbers(panel);
      revealPanelTab(panel);
      syncPmsNav();
    });
  };

  const focusRoom = (number) => {
    const exists = (state.rooms || []).some((room) => String(room.number) === String(number));
    if (!exists) return false;
    state.roomFilter = "all";
    state.floorFilter = "all";
    switchPanel("map");
    renderMap();
    window.setTimeout(() => {
      const cell = document.querySelector(`#room-map [data-room="${number}"]`);
      if (!cell) return;
      const scroller = cell.closest(".room-map-scroll");
      if (scroller) {
        const cellRect = cell.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const top =
          scroller.scrollTop +
          (cellRect.top - scrollerRect.top) -
          (scroller.clientHeight - cellRect.height) / 2;
        scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      } else {
        cell.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      cell.classList.add("is-focused");
      window.setTimeout(() => cell.classList.remove("is-focused"), 3400);
      cell.focus({ preventScroll: true });
    }, 140);
    return true;
  };

  const focusTask = (taskId) => {
    const exists = (state.tasks || []).some((task) => task.id === taskId);
    if (!exists) return false;
    state.houseTab = "tasks";
    state.myTasksOnly = false;
    switchPanel("housekeeping");
    renderTasks();
    window.setTimeout(() => {
      const button = document.querySelector(`[data-task="${taskId}"]`);
      const row = button?.closest(".pms-row");
      row?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (row) {
        row.classList.add("is-focused");
        window.setTimeout(() => row.classList.remove("is-focused"), 3400);
      }
      (button || row)?.focus({ preventScroll: true });
    }, 160);
    return true;
  };

  const focusReservation = (reservationId) => {
    const arrival = (state.arrivals || []).find((item) => item.id === reservationId);
    if (!arrival) return false;
    state.arrivalsFilter = "all";
    state.arrivalsSearch = "";
    const search = $("#arrivals-search");
    if (search) search.value = "";
    switchPanel("arrivals");
    renderArrivals();
    window.setTimeout(() => {
      const row = document.querySelector(`#arrivals-table [data-arrival-id="${reservationId}"]`);
      if (!row) return;
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      row.classList.add("is-focused");
      window.setTimeout(() => row.classList.remove("is-focused"), 3400);
      row.focus({ preventScroll: true });
    }, 160);
    return true;
  };

  window.HospedePms = { switchPanel, focusRoom, focusTask, focusReservation };

  const renderGroupRooming = (group) => {
    const host = $("#pms-group-rooming");
    if (!host) return;
    const rooming = group.rooming || {};
    const assignments = [...(rooming.assignments || [])].sort((a, b) =>
      String(a.room).localeCompare(String(b.room), "pt-BR", { numeric: true })
    );
    const unassigned = (rooming.unassigned || [])
      .map((id) => group.passengers.find((person) => person.id === id)?.name)
      .filter(Boolean);
    const role = document.body.dataset.role;
    host.hidden = false;
    host.innerHTML = `
      <div class="pms-rooming__head">
        <div>
          <p class="pms-rooming__eyebrow">Rooming do grupo</p>
          <h3>${escapeHTML(group.name)}</h3>
        </div>
        <a class="pms-btn" href="rooming.html?tenant=${encodeURIComponent(currentTenant.slug)}${
          role ? `&role=${encodeURIComponent(role)}` : ""
        }&groupId=${encodeURIComponent(group.id)}">Abrir Roomlist</a>
      </div>
      <div class="pms-rooming__grid">
        ${assignments
          .map(
            (assignment) => `<article class="pms-rooming__room">
          <header><strong>${escapeHTML(assignment.room)}</strong><span>${escapeHTML(assignment.floor)}º andar</span></header>
          <p>${escapeHTML((assignment.guests || []).join(" · "))}</p>
          <small>${escapeHTML(assignment.family || "Grupo")}</small>
        </article>`
          )
          .join("")}
        ${
          unassigned.length
            ? `<article class="pms-rooming__room is-open">
          <header><strong>Sem quarto</strong><span>${unassigned.length}</span></header>
          <p>${escapeHTML(unassigned.join(" · "))}</p>
          <small>Pendente de alocação</small>
        </article>`
            : ""
        }
      </div>`;
  };

  ready.then(({ tenant }) => {
    currentTenant = tenant;
    store = window.HospedeStore.use(tenant);
    $("#arrivals-search")?.addEventListener("input", (event) => {
      state.arrivalsSearch = event.target.value;
      renderArrivals();
    });
    const pms = tenant.pms || {};
    state.channels = pms.channels || [];
    state.alerts = pms.alerts || [];
    state.adr = pms.adr || 0;
    state.revpar = pms.revpar || 0;
    syncFromStore();

    const urlParams = new URLSearchParams(location.search);
    const roleOfStaff = window.Hospede.roleForStaff;
    const staffList = store.state.staff || [];
    const role = window.Hospede.role || document.body.dataset.role || "recepcao";
    const resolvedStaffId = window.Hospede.staffId || "";
    const resolvedStaff = resolvedStaffId ? staffList.find((person) => person.id === resolvedStaffId) : null;
    const staffRecord =
      (resolvedStaff && roleOfStaff(resolvedStaff) === role ? resolvedStaff : null) ||
      staffList.find((person) => roleOfStaff(person) === role) ||
      null;
    state.staffId = staffRecord ? staffRecord.id : "";
    document.body.dataset.role = role;
    $$("[data-finance-only]").forEach((element) => {
      element.hidden = !["recepcao", "diretoria"].includes(role);
    });

    $$("[data-brand-name]").forEach((el) => (el.textContent = tenant.brand.name));
    $$("[data-module-link]").forEach((link) => {
      link.href = `${link.dataset.moduleLink}.html?tenant=${encodeURIComponent(tenant.slug)}${
        document.body.dataset.role ? `&role=${encodeURIComponent(document.body.dataset.role)}` : ""
      }`;
    });

    renderAll();
    const sideScroll = $(".pms-side__scroll");
    if (sideScroll) {
      const syncSideScroll = () => {
        const scrollable = sideScroll.scrollHeight > sideScroll.clientHeight + 2;
        sideScroll.classList.toggle("is-scrollable", scrollable);
        sideScroll.classList.toggle(
          "is-at-end",
          scrollable && sideScroll.scrollTop + sideScroll.clientHeight >= sideScroll.scrollHeight - 2
        );
      };
      sideScroll.addEventListener("scroll", syncSideScroll, { passive: true });
      if ("ResizeObserver" in window) new ResizeObserver(syncSideScroll).observe(sideScroll);
      syncSideScroll();
    }
    const requestedPanel = new URLSearchParams(location.search).get("panel");
    const requestedGroup = new URLSearchParams(location.search).get("groupId");
    const requestedTask = new URLSearchParams(location.search).get("task");
    if (requestedPanel === "housekeeping") {
      switchPanel("housekeeping");
      if (requestedGroup) {
        const group = store.state.groups.find((item) => item.id === requestedGroup);
        if (group) {
          const sub = $(".pms-top__sub");
          if (sub) sub.textContent = `Governança · ${group.name} · ${group.rooming?.assignments?.length || 0} quartos com rooming`;
          renderGroupRooming(group);
        }
      }
    }
    if (["tickets", "requests", "departures", "map", "rates", "fnrh"].includes(requestedPanel)) {
      switchPanel(requestedPanel);
    }
    if (requestedPanel === "housekeeping" && requestedTask) {
      window.setTimeout(() => {
        const button = document.querySelector(`[data-task="${requestedTask}"]`);
        button?.closest(".pms-row")?.scrollIntoView({ behavior: "smooth", block: "center" });
        button?.focus({ preventScroll: true });
      }, 250);
    }
    const pmsNav = $(".pms-nav");
    if (pmsNav) {
      pmsNav.addEventListener("scroll", syncPmsNav, { passive: true });
      window.addEventListener("resize", syncPmsNav, { passive: true });
      syncPmsNav();
      requestAnimationFrame(syncPmsNav);
    }
    requestAnimationFrame(() => animatePanelNumbers(state.activePanel || "overview"));
    channelBars("#channel-bars");
    channelBars("#channel-bars-2");

    $$("[data-panel]").forEach((button) =>
      button.addEventListener("click", () => {
        const changed = state.activePanel !== button.dataset.panel;
        switchPanel(button.dataset.panel);
        if (!changed) return;
        if (!window.matchMedia("(max-width: 980px)").matches) return;
        $("#pms-title")?.focus({ preventScroll: true });
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
        });
      })
    );
    $$("[data-house-tab]").forEach((button) => button.addEventListener("click", () => setHouseTab(button.dataset.houseTab)));
    $("#my-tasks-toggle")?.addEventListener("click", () => {
      state.myTasksOnly = !state.myTasksOnly;
      renderAll();
    });

    const equipeLink = $("#equipe-app-link");
    if (equipeLink) {
      equipeLink.href = `equipe.html?tenant=${encodeURIComponent(currentTenant.slug)}&staff=${encodeURIComponent(
        state.staffId
      )}`;
    }
    $$("[data-owner-only]").forEach((element) => {
      element.hidden = role !== "diretoria";
    });
    const accessName = $("#access-name");
    const accessAvatar = $("#access-avatar");
    if (accessName) accessName.textContent = staffRecord ? `${staffRecord.name} · ${staffRecord.role}` : role === "diretoria" ? "Camila · Diretoria" : "Ana · Recepção";
    if (accessAvatar) {
      accessAvatar.textContent = staffRecord ? staffRecord.name.charAt(0).toUpperCase() : role === "diretoria" ? "C" : "A";
      accessAvatar.classList.toggle("pms-avatar--owner", role === "diretoria");
    }

    const profileToggle = $("#profile-toggle");
    const profileMenu = $("#profile-menu");
    const closeProfileMenu = () => {
      if (!profileMenu || profileMenu.hidden) return;
      profileMenu.hidden = true;
      profileToggle?.setAttribute("aria-expanded", "false");
    };
    const switchProfile = (next, staffId) => {
      closeProfileMenu();
      if (!next || (next === role && staffId === state.staffId)) return;
      try {
        localStorage.setItem("hospede:demo:role", next);
        localStorage.setItem("hospede:demo:staff", staffId || "");
        sessionStorage.setItem("hospede:demo:focus", next);
      } catch (_error) {
        /* modo privado */
      }
      const url = new URL(location.href);
      url.searchParams.set("role", next);
      if (staffId) url.searchParams.set("staff", staffId);
      else url.searchParams.delete("staff");
      location.href = url.toString();
    };
    if (profileToggle && profileMenu) {
      const profileItems = () => $$("[data-profile]", profileMenu);
      profileToggle.addEventListener("click", (event) => {
        event.stopPropagation();
        const open = profileMenu.hidden;
        profileMenu.hidden = !open;
        profileToggle.setAttribute("aria-expanded", String(open));
        if (open) {
          const current = profileMenu.querySelector('[aria-checked="true"]') || profileItems()[0];
          current?.focus();
        }
      });
      $$("[data-profile]").forEach((button) => {
        button.setAttribute(
          "aria-checked",
          String(button.dataset.staff ? button.dataset.staff === state.staffId : button.dataset.profile === role)
        );
        button.addEventListener("click", () =>
          switchProfile(button.dataset.profile, button.dataset.staff || "")
        );
      });
      profileMenu.addEventListener("keydown", (event) => {
        const items = profileItems();
        const index = items.indexOf(document.activeElement);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          items[(index + step + items.length) % items.length]?.focus();
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          items[event.key === "Home" ? 0 : items.length - 1]?.focus();
        } else if (event.key === "Tab") {
          event.preventDefault();
          closeProfileMenu();
          profileToggle.focus();
        }
      });
      document.addEventListener("click", (event) => {
        if (!event.target.closest(".pms-profile")) closeProfileMenu();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (profileMenu.hidden) return;
        closeProfileMenu();
        profileToggle.focus();
      });
    }

    $$("[data-close-staff]").forEach((button) => button.addEventListener("click", () => $("#staff-dialog").close()));
    $("#new-staff").addEventListener("click", () => {
      const form = $("#staff-form");
      form.reset();
      form.dataset.staffId = "";
      form.elements.pin.placeholder = "1234 padrão";
      $("#staff-dialog-title").textContent = "Nova pessoa";
      $("#staff-dialog").showModal();
      form.elements.name.focus();
    });
    document.addEventListener("click", async (event) => {
      const edit = event.target.closest("[data-edit-staff]");
      const remove = event.target.closest("[data-remove-staff]");
      if (edit) {
        const person = store.state.staff.find((item) => item.id === edit.dataset.editStaff);
        if (!person) return;
        const form = $("#staff-form");
        form.dataset.staffId = person.id;
        $("#staff-dialog-title").textContent = "Editar pessoa";
        form.elements.name.value = person.name;
        form.elements.role.value = person.role;
        form.elements.shift.value = person.shift;
        form.elements.phone.value = person.phone || "";
        form.elements.email.value = person.email || "";
        form.elements.status.value = person.status;
        form.elements.pin.value = "";
        form.elements.pin.placeholder = person.pinHash ? "Manter PIN atual" : "1234 padrão";
        form.elements.notes.value = person.notes || "";
        $("#staff-dialog").showModal();
        form.elements.name.focus();
      }
      if (remove) {
        const person = store.state.staff.find((item) => item.id === remove.dataset.removeStaff);
        if (!person) return;
        const confirmed = await window.Hospede.confirm({
          title: "Remover pessoa da equipe",
          message: `Remover ${person.name} da equipe?`,
          confirmLabel: "Remover"
        });
        if (!confirmed) return;
        store.removeStaff(person.id);
        renderTeam();
        toast(`${person.name} removida da equipe.`);
      }
    });
    $("#staff-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      data.pin = String(data.pin ?? "").trim();
      if (!data.pin) delete data.pin;
      const id = form.dataset.staffId;
      const result = id ? store.updateStaff(id, data) : store.addStaff(data);
      if (result && result.error) {
        toast(result.error);
        return;
      }
      toast(id ? `${data.name} atualizada.` : `${data.name} adicionada à equipe.`);
      form.closest("dialog").close();
      renderTeam();
    });

    $("#fnrh-info")?.addEventListener("click", () => $("#fnrh-info-dialog")?.showModal());
    $$("[data-close-fnrh-info]").forEach((button) =>
      button.addEventListener("click", () => $("#fnrh-info-dialog")?.close())
    );
    $("#fnrh-info-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#fnrh-info-dialog")) $("#fnrh-info-dialog").close();
    });

    $$("[data-close-room]").forEach((button) =>
      button.addEventListener("click", () => $("#room-dialog")?.close())
    );
    $("#room-dialog-confirm")?.addEventListener("change", updateRoomDialogState);
    $("#room-dialog-save")?.addEventListener("click", saveRoomDialog);
    $("#room-dialog")?.addEventListener("click", (event) => {
      if (event.target === $("#room-dialog")) $("#room-dialog").close();
    });

    $("#fnrh-send").addEventListener("click", () => {
      const count = store.sendFnrh();
      if (!count) return;
      renderAll();
      toast(`${count} ficha(s) transmitida(s) no ambiente de demonstração.`);
    });

    /* Cadastros por aba: hotel, reservas, quartos, tarefas, categorias, chamados, tarifas e FNRH */
    const todayISO = () => {
      const date = new Date();
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`;
    };
    const showFormError = (form, message) => {
      if (!form) return;
      let node = form.querySelector("[data-form-error]");
      if (!node) {
        node = document.createElement("p");
        node.className = "field-error";
        node.dataset.formError = "";
        node.setAttribute("role", "alert");
        const foot = form.querySelector(".dialog-foot");
        if (foot && foot.parentNode === form) foot.before(node);
        else form.appendChild(node);
      }
      node.textContent = message;
      node.hidden = false;
    };
    const clearFormError = (form) => {
      const node = form?.querySelector("[data-form-error]");
      if (node) {
        node.hidden = true;
        node.textContent = "";
      }
    };
    const bindDialogClose = (attr, dialogSelector) => {
      const dialog = $(dialogSelector);
      $$(`[data-close-${attr}]`).forEach((button) => button.addEventListener("click", () => dialog?.close()));
      dialog?.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    };
    const activeStaffOptions = () =>
      (store.state.staff || [])
        .filter((person) => person.status === "Ativo" && person.role !== "Diretoria")
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const sortedRooms = () =>
      [...(store.state.rooms || [])].sort((a, b) =>
        String(a.number).localeCompare(String(b.number), "pt-BR", { numeric: true })
      );

    const hotelForm = $("#hotel-form");
    const openHotelDialog = () => {
      const dialog = $("#hotel-dialog");
      if (!dialog || !hotelForm) return;
      const hotel = store.state.hotel || {};
      hotelForm.reset();
      clearFormError(hotelForm);
      Object.keys(hotel).forEach((key) => {
        const field = hotelForm.elements[key];
        if (field && !/checkbox|radio|file/.test(field.type || "")) field.value = hotel[key] ?? "";
      });
      dialog.showModal();
      hotelForm.elements.name?.focus();
    };
    $("#property-button")?.addEventListener("click", openHotelDialog);
    $("#hotel-top-button")?.addEventListener("click", openHotelDialog);
    hotelForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = store.updateHotel(Object.fromEntries(new FormData(hotelForm).entries()));
      if (result?.error) {
        showFormError(hotelForm, result.error);
        return;
      }
      $("#hotel-dialog")?.close();
      toast("Dados do hotel atualizados.");
    });

    const reservationForm = $("#reservation-form");
    const availableRooms = () =>
      sortedRooms().filter((room) => {
        if (room.status === "ocupado" || room.status === "manutencao") return false;
        return !store.state.reservations.some(
          (reservation) =>
            String(reservation.room) === String(room.number) &&
            ["confirmed", "pre-checkin", "in-house"].includes(reservation.status)
        );
      });
    const openReservationDialog = () => {
      const dialog = $("#reservation-dialog");
      if (!dialog || !reservationForm) return;
      reservationForm.reset();
      clearFormError(reservationForm);
      const select = $("#reservation-room");
      const rooms = availableRooms();
      if (select) {
        select.innerHTML = rooms.length
          ? rooms
              .map(
                (room) =>
                  `<option value="${escapeHTML(room.number)}">${escapeHTML(room.number)} · ${escapeHTML(
                    room.type
                  )} (${escapeHTML(STATUS[room.status]?.label || room.status)})</option>`
              )
              .join("")
          : `<option value="">Nenhum quarto livre</option>`;
        select.disabled = !rooms.length;
      }
      const submit = reservationForm.querySelector('button[type="submit"]');
      if (submit) submit.disabled = !rooms.length;
      const note = $("#reservation-note");
      if (note) {
        note.textContent = rooms.length
          ? `${rooms.length} quarto(s) livre(s) ou com vistoria em aberto para reserva.`
          : "Todos os quartos estão ocupados, em manutenção ou já têm reserva ativa.";
      }
      if (reservationForm.elements.checkin) reservationForm.elements.checkin.value = todayISO();
      dialog.showModal();
      (rooms.length ? select : reservationForm.elements.name)?.focus();
    };
    $("#new-reservation")?.addEventListener("click", openReservationDialog);
    reservationForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = store.addReservation(Object.fromEntries(new FormData(reservationForm).entries()));
      if (result?.error) {
        showFormError(reservationForm, result.error);
        return;
      }
      $("#reservation-dialog")?.close();
      switchPanel("arrivals");
      toast(`Reserva de ${result.guest.name} registrada no quarto ${result.room}.`);
    });

    const roomForm = $("#room-form");
    let editingRoomNumber = null;
    const populateRoomTypes = () => {
      const list = $("#room-type-options");
      if (!list) return;
      const types = [...new Set((store.state.rooms || []).map((room) => room.type).filter(Boolean))];
      list.innerHTML = types.map((type) => `<option value="${escapeHTML(type)}"></option>`).join("");
    };
    const openRoomManage = (room = null) => {
      const dialog = $("#room-manage-dialog");
      if (!dialog || !roomForm) return;
      editingRoomNumber = room ? room.number : null;
      roomForm.reset();
      clearFormError(roomForm);
      populateRoomTypes();
      const title = $("#room-manage-title");
      const remove = $("#room-remove");
      const statusField = $("#room-status-field");
      const numberInput = $("#room-number-input");
      const note = $("#room-manage-note");
      const submit = roomForm.querySelector('button[type="submit"]');
      if (room) {
        if (title) title.textContent = `Editar quarto ${room.number}`;
        if (numberInput) {
          numberInput.value = room.number;
          numberInput.readOnly = true;
        }
        roomForm.elements.floor.value = room.floor;
        roomForm.elements.type.value = room.type;
        if (statusField) statusField.hidden = true;
        roomForm.elements.status.disabled = true;
        if (remove) remove.hidden = false;
        if (submit) submit.textContent = "Salvar alterações";
        if (note) note.textContent = "Tipo e andar podem ser alterados aqui. Situação e hóspede ficam no mapa de quartos.";
      } else {
        if (title) title.textContent = "Novo quarto";
        if (numberInput) numberInput.readOnly = false;
        if (statusField) statusField.hidden = false;
        roomForm.elements.status.disabled = false;
        roomForm.elements.status.value = "livre";
        if (remove) remove.hidden = true;
        if (submit) submit.textContent = "Cadastrar quarto";
        if (note) note.textContent = "O quarto entra no mapa e recebe uma chave manual na recepção.";
        const maxFloor = (store.state.rooms || []).reduce(
          (max, item) => Math.max(max, Number(item.floor) || 0),
          0
        );
        roomForm.elements.floor.value = String(Math.min(30, Math.max(1, maxFloor || 1)));
      }
      dialog.showModal();
      (room ? roomForm.elements.type : numberInput)?.focus();
    };
    $("#new-room")?.addEventListener("click", () => openRoomManage(null));
    $("#room-edit-open")?.addEventListener("click", () => {
      const current = roomDialog.room
        ? store.state.rooms.find((item) => item.number === roomDialog.room.number)
        : null;
      if (!current) return;
      $("#room-dialog")?.close();
      openRoomManage(current);
    });
    roomForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(roomForm).entries());
      if (editingRoomNumber) {
        const result = store.updateRoom(editingRoomNumber, { type: data.type, floor: data.floor });
        if (result?.error) {
          showFormError(roomForm, result.error);
          return;
        }
        $("#room-manage-dialog")?.close();
        toast(`Quarto ${editingRoomNumber} atualizado.`);
        return;
      }
      const result = store.addRoom(data);
      if (result?.error) {
        showFormError(roomForm, result.error);
        return;
      }
      $("#room-manage-dialog")?.close();
      toast(`Quarto ${result.number} cadastrado.`);
    });
    $("#room-remove")?.addEventListener("click", () => {
      if (!editingRoomNumber) return;
      const number = editingRoomNumber;
      const result = store.removeRoom(number);
      if (result?.error) {
        showFormError(roomForm, result.error);
        return;
      }
      editingRoomNumber = null;
      $("#room-manage-dialog")?.close();
      $("#room-dialog")?.close();
      toast(`Quarto ${number} removido do mapa.`);
    });

    const taskForm = $("#task-form");
    $("#new-task")?.addEventListener("click", () => {
      const dialog = $("#task-dialog");
      if (!dialog || !taskForm) return;
      taskForm.reset();
      clearFormError(taskForm);
      const roomSelect = $("#task-room");
      if (roomSelect) {
        roomSelect.innerHTML = sortedRooms()
          .map(
            (room) =>
              `<option value="${escapeHTML(room.number)}">${escapeHTML(room.number)} · ${escapeHTML(room.type)}</option>`
          )
          .join("");
      }
      const assigneeSelect = $("#task-assignee");
      if (assigneeSelect) {
        assigneeSelect.innerHTML =
          `<option value="">Automático (por tipo)</option>` +
          activeStaffOptions()
            .map(
              (person) =>
                `<option value="${escapeHTML(person.name)}">${escapeHTML(person.name)} · ${escapeHTML(person.role)}</option>`
            )
            .join("");
      }
      if (state.roomFilter !== "all" && roomSelect) {
        const filtered = sortedRooms().find((room) => room.status === state.roomFilter);
        if (filtered) roomSelect.value = filtered.number;
      }
      dialog.showModal();
      taskForm.elements.task?.focus();
    });
    taskForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(taskForm).entries());
      let assignee = data.assignee;
      if (!assignee) {
        const targetRole = data.kind === "manutencao" ? "Manutenção" : "Governança";
        const person = activeStaffOptions().find((item) => item.role === targetRole);
        assignee = person?.name || (data.kind === "manutencao" ? "Tiago" : "Bia");
      }
      const task = store.addTask({
        room: data.room,
        task: data.task,
        kind: data.kind,
        priority: data.priority,
        assignee,
        source: "PMS"
      });
      if (!task) {
        showFormError(taskForm, "Não foi possível criar a tarefa.");
        return;
      }
      $("#task-dialog")?.close();
      toast(`Tarefa criada para o quarto ${task.room} com ${task.assignee}.`);
    });

    const categoryForm = $("#request-category-form");
    $("#request-categories")?.addEventListener("click", () => {
      const dialog = $("#request-categories-dialog");
      if (!dialog) return;
      clearFormError(categoryForm);
      renderCategoryList();
      dialog.showModal();
      categoryForm?.elements.name?.focus();
    });
    categoryForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const category = store.addRequestCategory(Object.fromEntries(new FormData(categoryForm).entries()));
      if (!category) {
        showFormError(categoryForm, "Informe uma categoria nova. Nomes repetidos não são aceitos.");
        return;
      }
      clearFormError(categoryForm);
      categoryForm.reset();
      renderCategoryList();
      categoryForm.elements.name?.focus();
      toast(`Categoria "${category.name}" adicionada.`);
    });

    const ticketForm = $("#ticket-form");
    $("#new-ticket")?.addEventListener("click", () => {
      const dialog = $("#ticket-dialog");
      if (!dialog || !ticketForm) return;
      ticketForm.reset();
      clearFormError(ticketForm);
      const roomSelect = $("#ticket-room");
      if (roomSelect) {
        roomSelect.innerHTML =
          `<option value="">Área comum</option>` +
          sortedRooms()
            .map(
              (room) =>
                `<option value="${escapeHTML(room.number)}">${escapeHTML(room.number)} · ${escapeHTML(room.type)}</option>`
            )
            .join("");
      }
      const assigneeSelect = $("#ticket-assignee");
      if (assigneeSelect) {
        assigneeSelect.innerHTML =
          `<option value="">Automático (por tipo)</option>` +
          activeStaffOptions()
            .map(
              (person) =>
                `<option value="${escapeHTML(person.id)}">${escapeHTML(person.name)} · ${escapeHTML(person.role)}</option>`
            )
            .join("");
      }
      dialog.showModal();
      ticketForm.elements.title?.focus();
    });
    ticketForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(ticketForm).entries());
      let assigneeId = data.assigneeId;
      if (!assigneeId) {
        const targetRole = data.type === "manutencao" ? "Manutenção" : "Governança";
        assigneeId = activeStaffOptions().find((person) => person.role === targetRole)?.id || "";
      }
      const ticket = store.createTicket({
        title: data.title,
        description: data.description,
        room: data.room,
        area: data.room ? `Quarto ${data.room}` : "Área comum",
        type: data.type,
        priority: data.priority,
        assigneeId: assigneeId || undefined,
        source: "PMS"
      });
      if (!ticket) {
        showFormError(ticketForm, "Não foi possível abrir o chamado.");
        return;
      }
      $("#ticket-dialog")?.close();
      switchPanel("tickets");
      toast(`Chamado ${ticket.id} aberto.`);
    });

    const rateForm = $("#rate-form");
    $("#new-rate")?.addEventListener("click", () => {
      const dialog = $("#rate-dialog");
      if (!dialog || !rateForm) return;
      rateForm.reset();
      clearFormError(rateForm);
      const date = new Date();
      if (rateForm.elements.date) {
        rateForm.elements.date.value = `${String(date.getDate()).padStart(2, "0")}/${String(
          date.getMonth() + 1
        ).padStart(2, "0")}`;
      }
      dialog.showModal();
      rateForm.elements.date?.focus();
    });
    rateForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = store.saveRate(Object.fromEntries(new FormData(rateForm).entries()));
      if (result?.error) {
        showFormError(rateForm, result.error);
        return;
      }
      $("#rate-dialog")?.close();
      toast(`Tarifa de ${result.date} salva: ${formatBRL(result.rate)}.`);
    });

    const fnrhSettingsForm = $("#fnrh-settings-form");
    $("#fnrh-settings")?.addEventListener("click", () => {
      const dialog = $("#fnrh-settings-dialog");
      if (!dialog || !fnrhSettingsForm) return;
      fnrhSettingsForm.reset();
      clearFormError(fnrhSettingsForm);
      const settings = store.state.fnrhSettings || {};
      const hotel = store.state.hotel || {};
      fnrhSettingsForm.elements.legalName.value = hotel.legalName || "";
      fnrhSettingsForm.elements.document.value = hotel.document || "";
      fnrhSettingsForm.elements.responsible.value = settings.responsible || "";
      fnrhSettingsForm.elements.email.value = settings.email || "";
      fnrhSettingsForm.elements.autoSend.checked = Boolean(settings.autoSend);
      dialog.showModal();
      fnrhSettingsForm.elements.responsible?.focus();
    });
    fnrhSettingsForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(fnrhSettingsForm).entries());
      data.autoSend = fnrhSettingsForm.elements.autoSend.checked;
      const result = store.updateFnrhSettings(data);
      if (result?.error) {
        showFormError(fnrhSettingsForm, result.error);
        return;
      }
      $("#fnrh-settings-dialog")?.close();
      toast("Configurações da FNRH salvas.");
    });

    bindDialogClose("hotel", "#hotel-dialog");
    bindDialogClose("reservation", "#reservation-dialog");
    bindDialogClose("room-manage", "#room-manage-dialog");
    bindDialogClose("task", "#task-dialog");
    bindDialogClose("categories", "#request-categories-dialog");
    bindDialogClose("ticket", "#ticket-dialog");
    bindDialogClose("rate", "#rate-dialog");
    bindDialogClose("fnrh-settings", "#fnrh-settings-dialog");

    store.subscribe(() => {
      syncFromStore();
      renderAll();
    });

    store.onStorage();
    syncFromStore();
    renderAll();
  });
})();
