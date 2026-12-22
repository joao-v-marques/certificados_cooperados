/**
 * Página de cooperados: lista os cadastrados, cadastra ou edita por um modal e
 * desativa ou reativa por outro.
 *
 * Contrato com o HTML (data-*):
 *   [data-open-member-modal]  botão do cabeçalho que abre o modal de cadastro
 *   [data-member-modal]       <dialog> do cadastro e da edição
 *   [data-member-form]        formulário dentro do modal, submit interceptado
 *   [data-modal-title], [data-modal-subtitle]
 *                             textos do modal, reescritos a cada abertura
 *   [data-form-error]         recusa que não é de campo, no rodapé do modal
 *   [data-form-submit]        botão de cadastrar / salvar
 *   [data-edit-member="<id>"] botão "Editar" de cada linha da tabela
 *   [data-status-member="<id>"]
 *                             botão "Desativar" / "Reativar" de cada linha
 *   [data-status-modal]       <dialog> da troca de situação, com o form
 *                             [data-status-form] e os textos
 *                             [data-status-title], [data-status-subtitle],
 *                             a ficha [data-status-name], [data-status-email],
 *                             [data-status-meta], [data-status-badge], o bloco
 *                             do campo [data-status-date-field], a recusa
 *                             [data-status-error] e [data-status-confirm]
 *   [data-status-timeline]    régua de permanência (estado em data-state e
 *                             data-start), com [data-timeline-start],
 *                             [data-timeline-span] e [data-timeline-end]
 *   [data-modal-close]        qualquer botão que fecha o modal em que está
 *   [data-date-readout]       campo de data com leitura ao vivo ("birth" ou
 *                             "admission"), escrita em [data-readout-for]
 *   [data-empty-state]        bloco de "nenhum cooperado cadastrado"
 *   [data-kpi-*]              valores e notas dos cards de indicador
 *   [data-profile-list]       listas do perfil dos ativos ("generation", "race")
 *
 * Por id: tbodyCooperativeMembers, os pares campo/erro listados em FIELDS
 * (nome, email, raça, nascimento, admissão, PCD) e o par cooperado-encerramento /
 * erro-encerramento do modal de situação.
 *
 * O sucesso sai em toast (ver utils/notyf.js). Com o modal aberto o toast
 * ficaria atrás dele, então a recusa vai para o rodapé do modal, e o que é de
 * um campo continua no <p class="field__error"> dele.
 */

import {dismissNotifications, notifyError, notifySuccess} from "../utils/notyf.js";

const API_URL = "/certificados-cooperados/api/v1/cooperative-members";

// Cooperados da última carga, por id: o "Editar" da linha abre com os dados
// que a tabela está mostrando, sem outra ida à API.
const membersById = new Map();

// O que estava digitado no cadastro quando uma edição foi aberta por cima.
// Volta para o formulário na próxima abertura do cadastro.
let createDraft = null;

// Liga o campo que o backend devolve em `fields` aos elementos da tela.
const FIELDS = {
    name: {inputId: "cooperado-nome", errorId: "erro-nome"},
    email: {inputId: "cooperado-email", errorId: "erro-email"},
    // Aqui o "input" é o <fieldset> dos rádios: ele recebe o aria-invalid, e o
    // foco vai para a opção marcada ou a primeira (ver focusField).
    race: {inputId: "cooperado-raca", errorId: "erro-raca"},
    birthDate: {inputId: "cooperado-nascimento", errorId: "erro-nascimento"},
    admissionDate: {inputId: "cooperado-admissao", errorId: "erro-admissao"},
    isPcd: {inputId: "cooperado-pcd", errorId: "erro-pcd"},
};

/* =========================================================================
   Erros de campo
   ========================================================================= */

// O nome do cooperado é digitado pelo usuário e volta da API, então não pode
// ser interpolado cru em innerHTML.
function escapeHtml(value) {
    const characters = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
    return String(value ?? "").replace(/[&<>"']/g, character => characters[character]);
}

// A API devolve LocalDate como "aaaa-mm-dd"; na tela sai "dd/mm/aaaa".
// Cadastro antigo sem a data mostra um traço.
function formatDate(isoDate) {
    if (!isoDate) return "-";
    const [year, month, day] = isoDate.split("-");
    return `${day}/${month}/${year}`;
}

function clearFieldErrors() {
    Object.values(FIELDS).forEach(({inputId, errorId}) => {
        const errorElement = document.getElementById(errorId);

        document.getElementById(inputId).removeAttribute("aria-invalid");
        errorElement.textContent = "";
        errorElement.classList.add("is-hidden");
    });
}

// Recebe o mapa `fields` do ApiError e devolve o primeiro campo marcado, para
// levar o foco até ele.
function showFieldErrors(fields) {
    let firstInvalid = null;

    Object.entries(fields).forEach(([field, message]) => {
        const target = FIELDS[field];
        if (!target) return;

        const input = document.getElementById(target.inputId);
        const errorElement = document.getElementById(target.errorId);

        input.setAttribute("aria-invalid", "true");
        errorElement.textContent = message;
        errorElement.classList.remove("is-hidden");

        if (!firstInvalid) firstInvalid = input;
    });

    return firstInvalid;
}

// Um <fieldset> não recebe foco: no grupo de rádios o foco vai para a opção
// marcada, ou para a primeira, que é onde o Tab entraria.
function focusField(element) {
    if (!element) return;

    if (element.tagName === "FIELDSET") {
        const radio = element.querySelector("input:checked") ?? element.querySelector("input");
        radio?.focus();
        return;
    }

    element.focus();
}

function showModalError(element, message) {
    element.textContent = message;
    element.classList.remove("is-hidden");
}

function clearModalError(element) {
    element.textContent = "";
    element.classList.add("is-hidden");
}

/* =========================================================================
   Datas

   Tudo em texto "aaaa-mm-dd", como o <input type="date"> entrega e a API
   recebe. Montar Date com essa string a leria em UTC e, no Brasil, o dia
   voltaria um; comparar as strings direto basta, porque o ano tem 4 dígitos.
   ========================================================================= */

function toIsoDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

function todayIso() {
    return toIsoDate(new Date());
}

function yesterdayIso() {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return toIsoDate(date);
}

// Anos completos entre duas datas "aaaa-mm-dd" (o aniversário só conta no dia).
function fullYearsBetween(startIso, endIso) {
    const [startYear, startMonth, startDay] = startIso.split("-").map(Number);
    const [endYear, endMonth, endDay] = endIso.split("-").map(Number);

    const beforeAnniversary = endMonth < startMonth || (endMonth === startMonth && endDay < startDay);
    return endYear - startYear - (beforeAnniversary ? 1 : 0);
}

function pluralYears(years) {
    return years === 1 ? "1 ano" : `${years} anos`;
}

// Mesmas faixas do enum Generation do backend (Pew Research, anos inclusivos).
// É só a leitura da tela: a geração gravada continua sendo a calculada lá. Se
// a régua mudar no Generation.java, mude aqui também.
// Da mais velha para a mais nova, que é também a ordem de exibição no perfil.
const GENERATIONS = [
    {code: "SILENT", firstYear: -Infinity, lastYear: 1945, label: "Geração silenciosa"},
    {code: "BABY_BOOMER", firstYear: 1946, lastYear: 1964, label: "Baby Boomer"},
    {code: "GEN_X", firstYear: 1965, lastYear: 1980, label: "Geração X"},
    {code: "MILLENNIAL", firstYear: 1981, lastYear: 1996, label: "Millennial (Geração Y)"},
    {code: "GEN_Z", firstYear: 1997, lastYear: 2012, label: "Geração Z"},
    {code: "GEN_ALPHA", firstYear: 2013, lastYear: Infinity, label: "Geração Alpha"},
];

// Anos de nascimento da faixa. As duas pontas são abertas na régua, então o
// texto diz isso em vez de inventar um ano inicial ou final.
function generationPeriod({firstYear, lastYear}) {
    if (firstYear === -Infinity) return `Até ${lastYear}`;
    if (lastYear === Infinity) return `A partir de ${firstYear}`;
    return `${firstYear} – ${lastYear}`;
}

function generationOf(birthIso) {
    const year = Number(birthIso.slice(0, 4));
    return GENERATIONS.find(generation => year <= generation.lastYear).label;
}

// Acima disso a idade quase certamente é erro de digitação no ano.
const MAX_PLAUSIBLE_AGE = 110;

// Data em que o cooperado saiu, quando a edição é de um inativo: o tempo de
// cooperativa é contado até ela, e não até hoje.
function exclusionDate() {
    return document.querySelector("[data-member-form]")?.dataset.exclusionDate || null;
}

// Devolve o texto da leitura, ou null para manter a dica original. Data no
// futuro não ganha leitura: a recusa dela sai no envio, com mensagem no campo.
function readoutText(kind, value) {
    const today = todayIso();
    if (!value || value > today) return null;

    if (kind === "birth") {
        const age = fullYearsBetween(value, today);
        if (age > MAX_PLAUSIBLE_AGE) return `Confira o ano: daria ${pluralYears(age)}`;
        return `${pluralYears(age)}, ${generationOf(value)}`;
    }

    const end = exclusionDate() ?? today;
    if (value > end) return null;

    const years = fullYearsBetween(value, end);
    const suffix = end === today ? "de cooperativa" : "de cooperativa até a exclusão";
    return years < 1 ? `Menos de 1 ano ${suffix}` : `${pluralYears(years)} ${suffix}`;
}

function updateReadout(input) {
    const readout = document.querySelector(`[data-readout-for="${input.id}"]`);
    if (!readout) return;

    // A dica escrita no HTML é guardada na primeira vez, para voltar quando o
    // campo for apagado ou o formulário limpo.
    readout.dataset.hint ??= readout.textContent.trim();

    const text = readoutText(input.dataset.dateReadout, input.value);
    readout.textContent = text ?? readout.dataset.hint;
    readout.classList.toggle("is-filled", text !== null);
}

function updateAllReadouts() {
    document.querySelectorAll("[data-date-readout]").forEach(updateReadout);
}

/* =========================================================================
   Indicadores

   Calculados aqui, com a lista que a tabela já pede, em vez de um endpoint
   próprio: são contagens simples sobre um cadastro que cabe inteiro na tela.
   Cadastro antigo, anterior aos campos de perfil, entra como "Sem informação"
   no perfil e fica fora da média de tempo de cooperativa.
   ========================================================================= */

const integerFormat = new Intl.NumberFormat("pt-BR");
const decimalFormat = new Intl.NumberFormat("pt-BR", {minimumFractionDigits: 1, maximumFractionDigits: 1});
const percentFormat = new Intl.NumberFormat("pt-BR", {style: "percent", maximumFractionDigits: 1});

// Mesma ordem e rótulos do enum Race. Ficam aqui porque o perfil mostra
// também as categorias sem nenhum cooperado, que não vêm na lista.
const RACES = [
    {code: "WHITE", label: "Branca"},
    {code: "BLACK", label: "Preta"},
    {code: "BROWN", label: "Parda"},
    {code: "YELLOW", label: "Amarela"},
    {code: "INDIGENOUS", label: "Indígena"},
    {code: "NOT_DECLARED", label: "Não declarada"},
];

const UNKNOWN_LABEL = "Sem informação";

function kpi(name) {
    return document.querySelector(`[data-kpi-${name}]`);
}

function plural(count, singular, pluralForm) {
    return `${integerFormat.format(count)} ${count === 1 ? singular : pluralForm}`;
}

// Anos (com fração) de uma data "aaaa-mm-dd" até hoje. Date.UTC nas duas
// pontas evita o deslocamento de fuso e de horário de verão.
function yearsSince(isoDate) {
    const [year, month, day] = isoDate.split("-").map(Number);
    const now = new Date();
    const start = Date.UTC(year, month - 1, day);
    const end = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return (end - start) / (365.25 * 24 * 60 * 60 * 1000);
}

function renderActive(members, active) {
    const total = members.length;
    const inactive = total - active.length;

    kpi("active").textContent = integerFormat.format(active.length);
    kpi("active-meter").style.width = total > 0 ? `${(active.length / total) * 100}%` : "0";

    kpi("active-note").innerHTML = total === 0
        ? "Nenhum cooperado cadastrado ainda"
        : `de <strong>${integerFormat.format(total)}</strong> cadastrados, ${plural(inactive, "inativo", "inativos")}`;
}

function renderAdmitted(members) {
    const year = new Date().getFullYear();
    const countIn = target => members.filter(member => member.admissionDate?.startsWith(`${target}-`)).length;

    kpi("admitted-label").textContent = `Admitidos em ${year}`;
    kpi("admitted").textContent = integerFormat.format(countIn(year));
    kpi("admitted-note").innerHTML = `<strong>${integerFormat.format(countIn(year - 1))}</strong> em ${year - 1}`;
}

function renderTenure(active) {
    const dated = active.filter(member => member.admissionDate);
    const missing = active.length - dated.length;
    const value = kpi("tenure");
    const unit = kpi("tenure-unit");
    const note = kpi("tenure-note");

    if (dated.length === 0) {
        value.textContent = "-";
        unit.textContent = "";
        note.textContent = active.length === 0
            ? "Nenhum cooperado ativo"
            : "Nenhum ativo tem data de admissão";
        return;
    }

    const average = dated.reduce((sum, member) => sum + yearsSince(member.admissionDate), 0) / dated.length;
    const shown = decimalFormat.format(average);

    value.textContent = shown;
    unit.textContent = shown === "1,0" ? "ano" : "anos";
    note.textContent = missing > 0
        ? `Entre os ativos; ${plural(missing, "está", "estão")} sem data de admissão`
        : "Entre os cooperados ativos";
}

function renderPcd(active) {
    const pcd = active.filter(member => member.isPcd).length;

    kpi("pcd").textContent = integerFormat.format(pcd);
    kpi("pcd-note").innerHTML = active.length === 0
        ? "Nenhum cooperado ativo"
        : `<strong>${percentFormat.format(pcd / active.length)}</strong> dos ativos`;
}

// Monta uma lista de medidores. `rows` é [{label, period, count, unknown}], já
// na ordem de exibição; a barra é a parte do total de ativos e `period` é a
// linha de apoio sob o nome, só para quem tem.
function renderMeterList(list, rows, total) {
    list.innerHTML = "";

    if (total === 0) {
        const empty = document.createElement("li");
        empty.className = "meter-list__empty";
        empty.textContent = "Nenhum cooperado ativo para compor o perfil.";
        list.appendChild(empty);
        return;
    }

    rows.forEach(({label, period, count, unknown}) => {
        const share = count / total;
        const row = document.createElement("li");
        row.className = unknown ? "meter-list__row is-unknown" : "meter-list__row";

        row.innerHTML = `
            <span class="meter-list__name">${escapeHtml(label)}</span>
            ${period ? `<span class="meter-list__period">${escapeHtml(period)}</span>` : ""}
            <span class="meter-list__track" aria-hidden="true"><span class="meter-list__fill"></span></span>
            <span class="meter-list__figure">
                <span class="meter-list__count">${integerFormat.format(count)}</span>
                <span class="meter-list__share">${percentFormat.format(share)}</span>
            </span>
        `;
        row.querySelector(".meter-list__fill").style.width = `${share * 100}%`;

        list.appendChild(row);
    });
}

function renderProfile(active) {
    // Geração: só as que têm alguém, na ordem cronológica. Mostrar a Geração
    // Alpha com zero, por exemplo, só ocuparia espaço. O rótulo vem da API.
    const generationRows = GENERATIONS
        .map(generation => {
            const members = active.filter(member => member.generation === generation.code);
            return {
                label: members[0]?.generationLabel ?? generation.label,
                period: generationPeriod(generation),
                count: members.length,
            };
        })
        .filter(row => row.count > 0);

    // Raça/cor: todas as categorias, mesmo com zero (ausência também é
    // informação aqui), da maior para a menor; "Não declarada" sempre no fim.
    const raceRows = RACES
        .map(({code, label}) => ({
            code,
            label,
            count: active.filter(member => member.race === code).length,
        }))
        .sort((a, b) => {
            if (a.code === "NOT_DECLARED") return 1;
            if (b.code === "NOT_DECLARED") return -1;
            return b.count - a.count;
        });

    const withoutGeneration = active.filter(member => !member.generation).length;
    if (withoutGeneration > 0) generationRows.push({label: UNKNOWN_LABEL, count: withoutGeneration, unknown: true});

    const withoutRace = active.filter(member => !member.race).length;
    if (withoutRace > 0) raceRows.push({label: UNKNOWN_LABEL, count: withoutRace, unknown: true});

    renderMeterList(document.querySelector('[data-profile-list="generation"]'), generationRows, active.length);
    renderMeterList(document.querySelector('[data-profile-list="race"]'), raceRows, active.length);
}

function renderIndicators(members) {
    const active = members.filter(member => member.isActive);

    renderActive(members, active);
    renderAdmitted(members);
    renderTenure(active);
    renderPcd(active);
    renderProfile(active);
}

/* =========================================================================
   Listagem
   ========================================================================= */

const EDIT_ICON = `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M9.5 3 13 6.5 5.5 14H2v-3.5L9.5 3Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>`;

const DEACTIVATE_ICON = `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.4"/>
        <path d="m4 12 8-8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;

const REACTIVATE_ICON = `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M12.25 1.75v3h-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;

// Preenche a tabela e, com a mesma lista, os indicadores do topo
async function populateCooperativeMembersTable() {
    const tbodyCooperativeMembers = document.getElementById("tbodyCooperativeMembers");
    const emptyState = document.querySelector("[data-empty-state]");

    tbodyCooperativeMembers.innerHTML = ``;

    const cooperativeMembersFragment = document.createDocumentFragment();

    try {
        const response = await fetch(API_URL);

        // Mesma regra do cadastro: sessão expirada volta para o login em vez de
        // virar "não foi possível carregar".
        if (response.status === 401) {
            window.location.href = "login";
            return;
        }

        if (!response.ok) {
            throw new Error(`A API respondeu ${response.status}`);
        }

        const responseJSON = await response.json();

        // A API devolve um array puro; a guarda evita quebrar caso isso mude.
        const cooperativeMembers = Array.isArray(responseJSON) ? responseJSON : [];

        membersById.clear();

        cooperativeMembers.forEach(cooperativeMember => {
            membersById.set(String(cooperativeMember.id), cooperativeMember);

            const isActive = cooperativeMember.isActive;

            const badgeClass = isActive ? "badge--success" : "badge--negative";
            const badgeLabel = isActive ? "Ativo" : "Inativo";

            // O botão de situação faz o contrário do estado atual.
            const statusModifier = isActive ? "deactivate" : "reactivate";
            const statusVerb = isActive ? "Desativar" : "Reativar";
            const otherVerb = isActive ? "Reativar" : "Desativar";

            const trCooperativeMembers = document.createElement("tr");

            // O email é opcional: sem ele a segunda linha do nome fica vazia.
            trCooperativeMembers.innerHTML = `
                <td data-label="Cooperado">
                    <span class="table__primary">${escapeHtml(cooperativeMember.name)}</span>
                    <span class="table__secondary">${escapeHtml(cooperativeMember.email)}</span>
                </td>
                <td data-label="Admissão" class="tabular">${escapeHtml(formatDate(cooperativeMember.admissionDate))}</td>
                <td data-label="Geração">${escapeHtml(cooperativeMember.generationLabel ?? "-")}</td>
                <td data-label="Cadastrado em" class="tabular">${escapeHtml(cooperativeMember.createdAt)}</td>
                <td data-label="Situação">
                    <span class="badge ${badgeClass}">${badgeLabel}</span>
                </td>
                <td class="table__actions">
                    <button type="button" class="btn btn--secondary members-table__edit"
                            data-edit-member="${cooperativeMember.id}" aria-haspopup="dialog">
                        ${EDIT_ICON}
                        Editar<span class="visually-hidden"> ${escapeHtml(cooperativeMember.name)}</span>
                    </button>
                    <button type="button"
                            class="btn btn--secondary members-table__status members-table__status--${statusModifier}"
                            data-status-member="${cooperativeMember.id}" aria-haspopup="dialog">
                        ${isActive ? DEACTIVATE_ICON : REACTIVATE_ICON}
                        <span class="members-table__status-label" data-reserve="${otherVerb}"><span>${statusVerb}</span></span><span
                            class="visually-hidden"> ${escapeHtml(cooperativeMember.name)}</span>
                    </button>
                </td>
            `;

            cooperativeMembersFragment.appendChild(trCooperativeMembers);
        });

        renderIndicators(cooperativeMembers);

        tbodyCooperativeMembers.appendChild(cooperativeMembersFragment);

        // Só agora, com a resposta em mãos, dá para afirmar que não há cooperado:
        // tem alguém na lista, esconde o bloco; lista vazia, revela.
        emptyState.hidden = cooperativeMembers.length > 0;
    } catch (error) {
        // Falha de rede não é "nenhum cooperado cadastrado" — o bloco continua
        // oculto para não mentir sobre o estado do cadastro.
        emptyState.hidden = true;

        notifyError("Não foi possível carregar a lista de cooperados. Atualize a página.");
        console.error(error);
    }
}

/* =========================================================================
   Cadastro e edição (POST / PUT)

   Os dois mandam o mesmo corpo JSON; o que muda é o id guardado no
   formulário (vazio no cadastro) e, com ele, o método e a URL.
   ========================================================================= */

// Campo vazio vai como null, e não "": assim uma recusa do backend sai pelo
// @NotNull do request, com mensagem no campo, em vez de falhar no JSON.
function valueOrNull(inputId) {
    return document.getElementById(inputId).value.trim() || null;
}

function readForm() {
    return {
        name: document.getElementById("cooperado-nome").value.trim(),
        // Campo opcional: em branco o backend grava null
        email: document.getElementById("cooperado-email").value.trim(),
        race: document.querySelector('#cooperado-raca input[name="race"]:checked')?.value ?? null,
        birthDate: valueOrNull("cooperado-nascimento"),
        admissionDate: valueOrNull("cooperado-admissao"),
        isPcd: document.getElementById("cooperado-pcd").checked,
    };
}

// Barra aqui o que a tela já sabe, com as mesmas mensagens do backend, para
// não gastar uma ida ao servidor. Unicidade de nome e e-mail fica com a API.
function validateLocally(payload) {
    const errors = {};
    const today = todayIso();

    if (!payload.name) errors.name = "Informe o nome do cooperado";

    if (payload.email && document.getElementById("cooperado-email").validity.typeMismatch) {
        errors.email = "Informe um email válido";
    }

    if (!payload.race) errors.race = "Selecione a raça/cor do cooperado";

    if (!payload.birthDate) errors.birthDate = "Informe a data de nascimento";
    else if (payload.birthDate >= today) errors.birthDate = "A data de nascimento precisa estar no passado";

    if (!payload.admissionDate) errors.admissionDate = "Informe a data de admissão";
    else if (payload.admissionDate > today) errors.admissionDate = "A data de admissão não pode estar no futuro";
    else if (payload.birthDate && !errors.birthDate && payload.admissionDate <= payload.birthDate) {
        errors.admissionDate = "A data de admissão precisa ser posterior à data de nascimento.";
    } else if (exclusionDate() && payload.admissionDate > exclusionDate()) {
        // Só na edição de um inativo: mesma regra e mensagem do update.
        errors.admissionDate = "A data de admissão não pode ser posterior à data de exclusão do cooperado.";
    }

    return errors;
}

async function saveCooperativeMember(id, payload) {
    return fetch(id ? `${API_URL}/${id}` : API_URL, {
        method: id ? "PUT" : "POST",
        credentials: "same-origin",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload),
    });
}

async function handleSubmit(event) {
    event.preventDefault();

    // Guardado agora: depois do primeiro await o event.currentTarget já é null,
    // porque o disparo do evento terminou.
    const form = event.currentTarget;
    const modal = form.closest("dialog");
    const submitButton = form.querySelector("[data-form-submit]");
    const errorElement = form.querySelector("[data-form-error]");
    const id = form.dataset.id;

    clearFieldErrors();
    clearModalError(errorElement);

    const payload = readForm();

    const localErrors = validateLocally(payload);
    if (Object.keys(localErrors).length > 0) {
        focusField(showFieldErrors(localErrors));
        return;
    }

    submitButton.disabled = true;
    submitButton.classList.add("is-loading");

    try {
        const response = await saveCooperativeMember(id, payload);

        // Sessão expirada no meio do envio: o entryPoint responde 401 e a
        // página de login mostra o aviso.
        if (response.status === 401) {
            window.location.href = "login";
            return;
        }

        const body = await response.json().catch(() => null);

        // O corpo da recusa é sempre {message, fields}: `fields` vem preenchido
        // na validação das anotações e vazio na regra de negócio (nome ou
        // e-mail repetido, admissão antes do nascimento ou depois da exclusão,
        // cooperado que não existe mais).
        if (!response.ok) {
            const fallback = id
                ? "Não foi possível salvar as alterações. Tente de novo."
                : "Não foi possível cadastrar o cooperado. Tente de novo.";
            showModalError(errorElement, body?.message || fallback);
            focusField(showFieldErrors(body?.fields ?? {}));
            return;
        }

        // Fechar antes de avisar: com o <dialog> na top layer, o toast
        // desenhado embaixo dele passaria despercebido. E limpar só agora:
        // fechado sem cadastrar, o modal guarda o rascunho.
        form.reset();
        modal.close();
        dismissNotifications();

        const savedName = body?.name ?? payload.name;
        notifySuccess(id
            ? `${savedName} foi atualizado.`
            : `${savedName} foi cadastrado e já pode receber lançamento de curso.`);

        // A lista só é recarregada depois da resposta de sucesso, para não
        // mostrar um dado que o backend recusou.
        await populateCooperativeMembersTable();

        // A tabela foi redesenhada e o botão que abriu a edição não existe
        // mais: o foco volta para o "Editar" da mesma linha, já novo.
        if (id) document.querySelector(`[data-edit-member="${id}"]`)?.focus();
    } catch (error) {
        showModalError(errorElement, "Não foi possível conectar ao servidor. Tente de novo.");
        console.error(error);
    } finally {
        submitButton.disabled = false;
        submitButton.classList.remove("is-loading");
    }
}

/* =========================================================================
   Modal

   Abertura e fechamento são do <dialog> nativo: showModal() prende o foco,
   torna o resto da página inerte e faz o Esc fechar; ao fechar, o foco volta
   para o botão que abriu.
   ========================================================================= */

// Preenche o formulário com um objeto no formato do corpo da API, que é o
// mesmo de readForm(): serve ao cooperado da edição e ao rascunho guardado.
function fillForm(data) {
    document.getElementById("cooperado-nome").value = data.name ?? "";
    document.getElementById("cooperado-email").value = data.email ?? "";
    document.getElementById("cooperado-nascimento").value = data.birthDate ?? "";
    document.getElementById("cooperado-admissao").value = data.admissionDate ?? "";
    document.getElementById("cooperado-pcd").checked = Boolean(data.isPcd);

    document.querySelectorAll('#cooperado-raca input[name="race"]').forEach(radio => {
        radio.checked = radio.value === data.race;
    });
}

const CREATE_SUBTITLE = "Depois de cadastrado, ele já pode receber lançamento de curso.";
const EDIT_SUBTITLE = "As alterações valem a partir de agora. A situação do cooperado não muda por aqui.";
const LEGACY_SUBTITLE = "Este cadastro é anterior aos campos de perfil: preencha nascimento, admissão e raça/cor para salvar.";

// Sem `member` abre o cadastro; com ele, a edição desse cooperado.
function openMemberModal(member = null) {
    const modal = document.querySelector("[data-member-modal]");
    const form = modal.querySelector("[data-member-form]");
    const wasEditing = Boolean(form.dataset.id);

    if (member) {
        // Abrir uma edição por cima de um cadastro em andamento guarda o que
        // já foi digitado, para não perder o rascunho.
        if (!wasEditing) createDraft = readForm();

        form.reset();
        fillForm(member);
    } else if (wasEditing) {
        form.reset();
        if (createDraft) fillForm(createDraft);
        createDraft = null;
    }

    // Os erros de campo só continuam quando é o mesmo rascunho de cadastro
    // reaberto; a recusa do rodapé nunca vale para a abertura seguinte.
    if (member || wasEditing) clearFieldErrors();
    clearModalError(form.querySelector("[data-form-error]"));

    form.dataset.id = member ? String(member.id) : "";
    form.dataset.exclusionDate = member?.exclusionDate ?? "";

    const isLegacy = member && (!member.birthDate || !member.admissionDate || !member.race);
    form.querySelector("[data-modal-title]").textContent = member ? "Editar cooperado" : "Cadastrar cooperado";
    form.querySelector("[data-modal-subtitle]").textContent = !member ? CREATE_SUBTITLE
        : isLegacy ? LEGACY_SUBTITLE
        : EDIT_SUBTITLE;
    form.querySelector("[data-form-submit]").textContent = member ? "Salvar alterações" : "Cadastrar cooperado";

    // O limite das datas acompanha o dia: a página pode ficar aberta de um dia
    // para o outro. No inativo, a admissão não passa da exclusão.
    const today = todayIso();
    const exclusion = form.dataset.exclusionDate;
    document.getElementById("cooperado-nascimento").max = yesterdayIso();
    document.getElementById("cooperado-admissao").max = exclusion && exclusion < today ? exclusion : today;
    updateAllReadouts();

    modal.showModal();

    const nameInput = document.getElementById("cooperado-nome");
    nameInput.focus();
    if (member) nameInput.select();
}

function initCooperativeMemberModal() {
    const modal = document.querySelector("[data-member-modal]");
    const form = document.querySelector("[data-member-form]");
    const openButton = document.querySelector("[data-open-member-modal]");
    if (!modal || !form || !openButton) return;

    openButton.addEventListener("click", () => openMemberModal());

    // Um listener só no <tbody>: as linhas são redesenhadas a cada recarga.
    document.getElementById("tbodyCooperativeMembers").addEventListener("click", event => {
        const editButton = event.target.closest("[data-edit-member]");
        if (!editButton) return;

        const member = membersById.get(editButton.dataset.editMember);
        if (member) openMemberModal(member);
    });

    modal.querySelectorAll("[data-modal-close]").forEach(button => {
        button.addEventListener("click", () => modal.close());
    });

    form.addEventListener("submit", handleSubmit);

    form.querySelectorAll("[data-date-readout]").forEach(input => {
        input.addEventListener("input", () => updateReadout(input));
    });

    // form.reset() não dispara "input": as leituras e os erros voltam aqui.
    // O reset limpa os valores só depois do evento, daí o setTimeout.
    form.addEventListener("reset", () => {
        clearFieldErrors();
        clearModalError(form.querySelector("[data-form-error]"));
        setTimeout(updateAllReadouts);
    });
}

/* =========================================================================
   Situação (PATCH deactivate / reactivate)

   O mesmo modal serve aos dois sentidos, e o sentido sai do estado atual do
   cooperado: ativo abre a desativação, com o campo da data de encerramento;
   inativo abre a reativação, sem campo, porque o backend apaga a data.
   ========================================================================= */

const DEACTIVATE_SUBTITLE = "Ele deixa de receber lançamento de curso e sai dos indicadores dos ativos. "
    + "O cadastro e os cursos já lançados continuam guardados, e dá para reativar depois.";
const REACTIVATE_SUBTITLE = "Ele volta a receber lançamento de curso e a contar nos indicadores dos ativos. "
    + "A data de encerramento gravada é apagada.";

function statusModal() {
    return document.querySelector("[data-status-modal]");
}

function exclusionInput() {
    return document.getElementById("cooperado-encerramento");
}

function showExclusionError(message) {
    const errorElement = document.getElementById("erro-encerramento");

    exclusionInput().setAttribute("aria-invalid", "true");
    errorElement.textContent = message;
    errorElement.classList.remove("is-hidden");
}

function clearExclusionError() {
    const errorElement = document.getElementById("erro-encerramento");

    exclusionInput().removeAttribute("aria-invalid");
    errorElement.textContent = "";
    errorElement.classList.add("is-hidden");
}

// Mesmas regras do request e do service. As mensagens falam em encerramento,
// que é o nome do campo na tela; a recusa do backend, que só chega se esta
// passar, ainda diz "exclusão".
function validateExclusionDate(input, member) {
    if (input.validity.badInput) return "Informe a data completa, com dia, mês e ano";
    if (!input.value) return "Informe a data de encerramento";
    if (input.value > todayIso()) return "A data de encerramento não pode estar no futuro";
    if (member.admissionDate && input.value < member.admissionDate) {
        return "A data de encerramento não pode ser anterior à data de admissão do cooperado.";
    }
    return null;
}

function tenureText(admission, end, isClosed) {
    if (!admission) return "Sem data de admissão";

    // Inativo de antes da V10 pode não ter a data gravada: sem a ponta final
    // não há tempo a contar.
    if (!end) return "Sem data de encerramento";

    const years = fullYearsBetween(admission, end);
    const suffix = isClosed ? "de cooperativa" : "de cooperativa até hoje";
    return years < 1 ? `Menos de 1 ano ${suffix}` : `${pluralYears(years)} ${suffix}`;
}

// Redesenha a régua. Na desativação, `typedEnd` é o que está no campo: só
// fecha a régua quando a data é aceitável, e a recusa sai no envio, como no
// cadastro. Na reativação, a ponta final é a exclusão gravada.
function renderTimeline(member, typedEnd = "") {
    const timeline = document.querySelector("[data-status-timeline]");
    const admission = member.admissionDate;
    const today = todayIso();
    const deactivating = member.isActive;

    let end = null;
    if (!deactivating) {
        end = member.exclusionDate;
    } else if (typedEnd && typedEnd <= today && (!admission || typedEnd >= admission)) {
        end = typedEnd;
    }

    timeline.dataset.state = !deactivating ? "closed" : end ? "closing" : "open";
    timeline.dataset.start = admission ? "known" : "unknown";

    timeline.querySelector("[data-timeline-start]").textContent = admission ? formatDate(admission) : "Não informada";
    timeline.querySelector("[data-timeline-end]").textContent = end
        ? formatDate(end)
        : deactivating ? "A informar" : "Não informada";

    // Na desativação sem data, o tempo corre até hoje.
    timeline.querySelector("[data-timeline-span]").textContent = deactivating && !end
        ? tenureText(admission, today, false)
        : tenureText(admission, end, true);
}

function openStatusModal(member) {
    const modal = statusModal();
    const form = modal.querySelector("[data-status-form]");
    const confirmButton = form.querySelector("[data-status-confirm]");
    const input = exclusionInput();
    const deactivating = member.isActive;
    const verb = deactivating ? "Desativar" : "Reativar";

    form.reset();
    form.dataset.id = String(member.id);
    clearExclusionError();
    clearModalError(form.querySelector("[data-status-error]"));

    form.querySelector("[data-status-title]").textContent = `${verb} cooperado`;
    form.querySelector("[data-status-subtitle]").textContent = deactivating ? DEACTIVATE_SUBTITLE : REACTIVATE_SUBTITLE;

    // textContent, e não innerHTML: nome e e-mail vêm do cadastro.
    form.querySelector("[data-status-name]").textContent = member.name;
    form.querySelector("[data-status-email]").textContent = member.email ?? "";

    const meta = [member.generationLabel ?? "Geração não informada"];
    if (member.isPcd) meta.push("pessoa com deficiência");
    form.querySelector("[data-status-meta]").textContent = meta.join(", ");

    const badge = form.querySelector("[data-status-badge]");
    badge.className = `badge ${member.isActive ? "badge--success" : "badge--negative"}`;
    badge.textContent = member.isActive ? "Ativo" : "Inativo";

    // Só a desativação tem campo; escondido, ele também sai da ordem do Tab.
    form.querySelector("[data-status-date-field]").hidden = !deactivating;

    // O limite acompanha o dia (a página pode ficar aberta de um dia para o
    // outro) e o cooperado aberto. Cadastro antigo sem admissão não tem mínimo.
    input.max = todayIso();
    input.min = member.admissionDate ?? "";

    confirmButton.textContent = `${verb} cooperado`;
    confirmButton.classList.toggle("btn--danger", deactivating);
    confirmButton.classList.toggle("btn--primary", !deactivating);

    renderTimeline(member);

    modal.showModal();

    // Na desativação o que falta é a data; na reativação, só confirmar.
    if (deactivating) input.focus();
    else confirmButton.focus();
}

async function handleStatusSubmit(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const modal = form.closest("dialog");
    const confirmButton = form.querySelector("[data-status-confirm]");
    const errorElement = form.querySelector("[data-status-error]");
    const input = exclusionInput();
    const id = form.dataset.id;
    const member = membersById.get(id);

    // Enter repetido no campo não dispara um segundo PATCH enquanto o
    // primeiro não volta.
    if (!member || confirmButton.disabled) return;

    const deactivating = member.isActive;

    clearExclusionError();
    clearModalError(errorElement);

    const request = {method: "PATCH", credentials: "same-origin"};

    if (deactivating) {
        const message = validateExclusionDate(input, member);
        if (message) {
            showExclusionError(message);
            input.focus();
            return;
        }

        request.headers = {"Content-Type": "application/json"};
        request.body = JSON.stringify({exclusionDate: input.value});
    }

    confirmButton.disabled = true;
    confirmButton.classList.add("is-loading");

    try {
        const response = await fetch(`${API_URL}/${id}/${deactivating ? "deactivate" : "reactivate"}`, request);

        if (response.status === 401) {
            window.location.href = "login";
            return;
        }

        const body = await response.json().catch(() => null);

        if (!response.ok) {
            const fieldMessage = body?.fields?.exclusionDate;
            if (fieldMessage) {
                showExclusionError(fieldMessage);
                input.focus();
                return;
            }

            showModalError(errorElement, body?.message || (deactivating
                ? "Não foi possível desativar o cooperado. Tente de novo."
                : "Não foi possível reativar o cooperado. Tente de novo."));

            // "Já está inativo/ativo" quer dizer que a tabela ficou para trás
            // (troca feita em outra aba): recarregar deixa a linha certa para
            // quando o modal fechar.
            if (response.status === 400) populateCooperativeMembersTable();
            return;
        }

        modal.close();
        dismissNotifications();

        // O Notyf monta a mensagem com innerHTML.
        const name = escapeHtml(body?.name ?? member.name);
        notifySuccess(deactivating ? `${name} foi desativado.` : `${name} foi reativado.`);

        await populateCooperativeMembersTable();

        // A linha foi redesenhada: o foco volta para o botão de situação dela,
        // que agora faz o caminho inverso.
        document.querySelector(`[data-status-member="${id}"]`)?.focus();
    } catch (error) {
        showModalError(errorElement, "Não foi possível conectar ao servidor. Tente de novo.");
        console.error(error);
    } finally {
        confirmButton.disabled = false;
        confirmButton.classList.remove("is-loading");
    }
}

function initStatusModal() {
    const modal = statusModal();
    if (!modal) return;

    const form = modal.querySelector("[data-status-form]");
    const input = exclusionInput();

    // Delegado no <tbody>, como o "Editar": as linhas são redesenhadas a cada
    // recarga.
    document.getElementById("tbodyCooperativeMembers").addEventListener("click", event => {
        const statusButton = event.target.closest("[data-status-member]");
        if (!statusButton) return;

        const member = membersById.get(statusButton.dataset.statusMember);
        if (member) openStatusModal(member);
    });

    modal.querySelectorAll("[data-modal-close]").forEach(button => {
        button.addEventListener("click", () => modal.close());
    });

    input.addEventListener("input", () => {
        const member = membersById.get(form.dataset.id);
        if (member) renderTimeline(member, input.value);
    });

    form.addEventListener("submit", handleStatusSubmit);
}

/* =========================================================================
   Ligação
   ========================================================================= */

function init() {
    initCooperativeMemberModal();
    initStatusModal();
    populateCooperativeMembersTable();
}

// Rodar tudo
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init(); // DOM já está pronto para rodar
}
