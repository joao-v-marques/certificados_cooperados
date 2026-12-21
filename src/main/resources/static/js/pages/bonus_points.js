/**
 * Matriz da pontuação premiada: uma linha por cooperado ativo, uma coluna por
 * evento do ano.
 *
 * Endpoints (sob o context-path da aplicação):
 *   GET /api/v1/bonus-points/report?year=   cabeçalho, colunas, linhas e faixas
 *   GET /api/v1/bonus-letters?year=         quem já tem carta salva no ano
 *   GET /api/v1/benefit-options             catálogo do modal da carta
 *   GET /api/v1/bonus-letters/{ano}/members/{id}       carta salva (204 = ainda não há)
 *   PUT /api/v1/bonus-letters/{ano}/members/{id}       {items: [{optionId, quantity}], complement}
 *   GET /api/v1/bonus-letters/{ano}/members/{id}/pdf   PDF da carta
 *   GET /api/v1/bonus-letters/{ano}/pdf                zip com as cartas salvas do ano
 *
 * Tudo vem dessa chamada só, de propósito: indicadores, colunas e linhas são
 * recortes do mesmo ano, e separar em duas chamadas abriria a chance de a tela
 * mostrar cabeçalho de um ano e matriz de outro.
 *
 * A tela não calcula nada além de médias de exibição. Percentual, faixa e total
 * possível chegam prontos do backend — a régua das faixas é regra de negócio da
 * PointsBandPolicy, e duplicá-la aqui garantiria divergência na primeira vez que
 * ela mudasse. Os limites da legenda também vêm da resposta, pelo mesmo motivo.
 *
 * A carta segue a mesma ideia: a prévia da frase de benefícios é a que o
 * servidor devolveu no último salvamento, nunca uma montagem feita aqui.
 *
 * Contrato com o HTML (data-*):
 *   [data-year-filter]     select do ano-base, escopa a tela inteira
 *   [data-report]          bloco da matriz inteira, oculto até a carga terminar
 *   [data-empty-state]     bloco de "nenhum cooperado ativo"
 *   [data-kpi-*]           os quatro indicadores do topo
 *   [data-band-legend]     <ul> da legenda de faixas
 *   [data-matrix-head]     <tr> do cabeçalho da matriz
 *   [data-matrix-body]     <tbody> da matriz
 *   [data-matrix-caption]  linha de apoio do card
 *   [data-no-events-note]  aviso de ano sem evento cadastrado
 *   [data-table-count]     rodapé com a contagem
 *   [data-table-filters]   barra de filtros da matriz; qualquer mudança refiltra
 *   [data-filter-clear]    zera os quatro campos de uma vez
 *   [data-letters-count]   quantas cartas do ano estão salvas e quantas pendentes
 *   [data-letters-zip]     baixa o zip com as cartas salvas do ano
 *   [data-letter-open="<id>"]  botão da linha que abre a carta do cooperado
 *
 * Modal da carta:
 *   [data-letter-modal]    <dialog> da carta
 *   [data-letter-form]     formulário; o submit salva
 *   [data-letter-subtitle] cooperado, ano-base e faixa
 *   [data-letter-fields]   <fieldset> desabilitado enquanto a carta carrega
 *   [data-letter-legend]   legenda com o ano dos benefícios
 *   [data-letter-options]  <ol> do catálogo; cada <li> leva [data-option-id]
 *     [data-option-check]     checkbox da opção
 *     [data-option-order]     posição na frase, pela ordem em que foi marcada
 *     [data-option-quantity]  quantidade, só nas opções que pedem
 *   [data-letter-retired]  aviso de item salvo cuja opção foi desativada
 *   [data-letter-complement]       textarea do complemento
 *   [data-letter-complement-count] contador de caracteres
 *   [data-letter-preview]      a frase salva, como sai no PDF
 *   [data-letter-preview-note] aviso de alteração ainda não salva
 *   [data-letter-error]    recusa no rodapé do modal
 *   [data-letter-status]   confirmação no rodapé do modal
 *   [data-letter-pdf]      baixa o PDF da carta salva
 *   [data-letter-save]     botão de salvar
 *   [data-modal-close]     qualquer botão que fecha o modal
 */

import {notifyError, notifyInfo} from "../utils/notyf.js";
import {downloadFile} from "../utils/download.js";

const REPORT_URL = "/certificados-cooperados/api/v1/bonus-points/report";
const LETTERS_URL = "/certificados-cooperados/api/v1/bonus-letters";
const OPTIONS_URL = "/certificados-cooperados/api/v1/benefit-options";

/** Complemento sugerido numa carta nova, igual ao do modelo em Word. */
const DEFAULT_COMPLEMENT = "que serão pagos na próxima produção.";

const COMPLEMENT_MAX_LENGTH = 300;
const QUANTITY_MAX = 365;

/** Ano-base em vigor na tela. */
let currentYear = new Date().getFullYear();

/** Resposta do ano em vigor, guardada para os filtros refazerem a matriz sem
 *  nova chamada à API a cada campo trocado. */
let currentReport = null;

/** memberId → updatedAt de quem já tem carta salva no ano em vigor. */
let lettersByMember = new Map();

/** Cada carga ganha um número; resposta que chega depois de outra carga
 *  (troca rápida de ano) é de um ano antigo e é descartada. */
let loadSequence = 0;

/** Catálogo do modal, carregado na primeira abertura e reaproveitado. */
let benefitOptions = null;

/* =========================================================================
   Texto vindo do banco
   ========================================================================= */

/** O nome do cooperado e o do evento vêm do cadastro: não podem virar marcação. */
function escapeHtml(value) {
    const characters = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
    return String(value ?? "").replace(/[&<>"']/g, character => characters[character]);
}

function formatDate(isoDate) {
    if (!isoDate) return "";
    const [, month, day] = String(isoDate).split("-");
    return `${day}/${month}`;
}

/* =========================================================================
   Chamada à API
   ========================================================================= */

/**
 * Devolve {ok, status, body} — ou `null` quando a sessão caiu e a navegação
 * para o login já foi disparada. 204 chega com body nulo.
 */
async function apiRequest(url, {method = "GET", body} = {}) {
    const options = {method, credentials: "same-origin"};

    if (body !== undefined) {
        options.headers = {"Content-Type": "application/json"};
        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);

    if (response.status === 401) {
        window.location.href = "login";
        return null;
    }

    const parsed = await response.json().catch(() => null);

    return {ok: response.ok, status: response.status, body: parsed};
}

/* =========================================================================
   Ano-base
   ========================================================================= */

function fillYearFilter(availableYears) {
    const select = document.querySelector("[data-year-filter]");

    // O ano em vigor entra na lista mesmo que o backend não o tenha devolvido,
    // senão o select ficaria sem a opção que está selecionada.
    const years = [...new Set([...(availableYears ?? []), currentYear])]
        .sort((a, b) => b - a);

    select.innerHTML = years
        .map(year => `<option value="${year}">${year}</option>`)
        .join("");

    select.value = String(currentYear);
}

/* =========================================================================
   Indicadores
   ========================================================================= */

function updateSummary(report) {
    const members = report.members ?? [];

    document.querySelector("[data-kpi-max]").textContent = report.maxPossiblePoints;
    document.querySelector("[data-kpi-max-note]").textContent =
        `${report.totalEventPoints} em eventos + ${report.annualGoalPoints} da meta de cursos.`;

    document.querySelector("[data-kpi-members]").textContent = report.totalMembers;
    document.querySelector("[data-kpi-members-note]").textContent =
        `${report.events?.length ?? 0} evento(s) premiado(s) no ano.`;

    // Média simples do percentual de cada um: é o que a diretoria pergunta.
    const average = members.length
        ? Math.round(members.reduce((sum, member) => sum + member.percentage, 0) / members.length)
        : 0;

    document.querySelector("[data-kpi-average]").textContent = `${average}%`;

    const zero = members.filter(member => member.totalPoints === 0).length;

    document.querySelector("[data-kpi-zero]").textContent = zero;
    document.querySelector("[data-kpi-zero-note]").textContent =
        zero === 0
            ? "Todos já somaram algum ponto."
            : "Sem nenhum curso nem evento no ano.";
}

/* =========================================================================
   Legenda das faixas
   ========================================================================= */

/** Nome de cada faixa por cor, na ordem definida pela PointsBandPolicy. */
const BAND_NAMES = {1: "Preta", 2: "Roxa", 3: "Vermelha", 4: "Amarela", 5: "Verde"};

function bandLabel(band) {
    return `Faixa ${BAND_NAMES[band] ?? band}`;
}

function renderBandLegend(report) {
    const legend = document.querySelector("[data-band-legend]");
    const members = report.members ?? [];

    legend.innerHTML = (report.bands ?? [])
        .map(band => {
            const count = members.filter(member => member.band === band.band).length;
            const label = count === 1 ? "1 cooperado" : `${count} cooperados`;

            return `
                <li class="band-legend__item band-legend__item--${band.band}">
                    <span class="band-legend__range">${band.lowerBoundPercent}% a ${band.upperBoundPercent}%</span>
                    <span class="band-legend__name">${bandLabel(band.band)}</span>
                    <span class="band-legend__count">${label}</span>
                </li>
            `;
        })
        .join("");
}

/* =========================================================================
   Filtros da matriz
   ========================================================================= */

const filterElements = () => ({
    name: document.getElementById("filtro-nome"),
    band: document.getElementById("filtro-faixa"),
    event: document.getElementById("filtro-evento"),
    participation: document.getElementById("filtro-participacao"),
});

function readFilters() {
    const elements = filterElements();

    return {
        name: elements.name.value.trim().toLowerCase(),
        band: elements.band.value,
        event: elements.event.value,
        participation: elements.participation.value,
    };
}

const hasActiveFilters = filters => Object.values(filters).some(value => value !== "");

/**
 * Participação só faz sentido com um evento escolhido: sem isso o campo
 * fica desabilitado e limpo, para não sugerir um filtro que não filtra nada.
 */
function syncParticipationAvailability() {
    const elements = filterElements();
    const hasEvent = elements.event.value !== "";

    elements.participation.disabled = !hasEvent;
    if (!hasEvent) elements.participation.value = "";
}

/** Substitui as opções de um select preservando a escolha atual, se ela
 *  ainda existir na nova lista — senão o filtro voltaria sozinho para
 *  "todos" a cada troca de ano. */
function fillFilterSelect(select, pairs) {
    const placeholder = select.querySelector("option");
    const previous = select.value;

    select.innerHTML = "";
    select.appendChild(placeholder);

    pairs.forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
    });

    select.value = [...select.options].some(option => option.value === previous) ? previous : "";
}

function populateBandFilter(bands) {
    fillFilterSelect(
        document.getElementById("filtro-faixa"),
        (bands ?? []).map(band => [String(band.band), bandLabel(band.band)]),
    );
}

function populateEventFilter(events) {
    fillFilterSelect(
        document.getElementById("filtro-evento"),
        (events ?? []).map(event => [String(event.id), event.name]),
    );
}

function filterMembers(members, filters) {
    return members.filter(member => {
        if (filters.name && !member.name.toLowerCase().includes(filters.name)) return false;
        if (filters.band && String(member.band) !== filters.band) return false;

        if (filters.event) {
            const participated = new Set(member.participatedEventIds ?? []).has(Number(filters.event));
            if (filters.participation === "sim" && !participated) return false;
            if (filters.participation === "nao" && participated) return false;
        }

        return true;
    });
}

function applyFilters() {
    if (!currentReport) return;

    syncParticipationAvailability();

    const filters = readFilters();
    const filtering = hasActiveFilters(filters);

    document.querySelector("[data-filter-clear]").disabled = !filtering;

    const allMembers = currentReport.members ?? [];
    const filteredMembers = filterMembers(allMembers, filters);

    renderMatrixBody(currentReport, filteredMembers, filtering);
}

/* =========================================================================
   Matriz
   ========================================================================= */

function renderHead(events) {
    const head = document.querySelector("[data-matrix-head]");

    // O nome vai dentro de um <span> porque é ele que carrega o teto de largura:
    // max-width na própria célula tem comportamento indefinido em tabela.
    const eventColumns = events
        .map(event => `
            <th scope="col" class="matrix__event">
                <span class="matrix__event-name">${escapeHtml(event.name)}</span>
                <span class="matrix__event-points">${formatDate(event.eventDate)} · ${event.points} pts</span>
            </th>
        `)
        .join("");

    // matrix__num, e não o table__num do componente: aqui o cabeçalho acompanha
    // o valor, que a matriz centraliza.
    head.innerHTML = `
        <th scope="col">Cooperado</th>
        <th scope="col" class="matrix__num">Cursos</th>
        ${eventColumns}
        <th scope="col" class="matrix__num">Total</th>
        <th scope="col" class="matrix__num">%</th>
        <th scope="col" class="matrix__num">Faixa</th>
        <th scope="col" class="matrix__num">Carta</th>
    `;
}

function buildRow(member, events) {
    const row = document.createElement("tr");

    // A resposta manda os ids em que houve participação, e não uma célula por
    // evento: com 200 cooperados e 6 eventos seriam 1200 células quase vazias.
    const participated = new Set(member.participatedEventIds ?? []);

    const eventCells = events
        .map(event => participated.has(event.id)
            ? `<td class="matrix__cell matrix__hit" data-label="${escapeHtml(event.name)}">${event.points}</td>`
            : `<td class="matrix__cell matrix__miss" data-label="${escapeHtml(event.name)}">—</td>`)
        .join("");

    // A coluna do nome tem largura limitada e corta com reticências, então o nome
    // inteiro precisa continuar alcançável pelo title. O teto vive no <span>, e
    // não na célula, pelo mesmo motivo do cabeçalho de evento.
    row.innerHTML = `
        <th scope="row" title="${escapeHtml(member.name)}"><span class="matrix__member-name">${escapeHtml(member.name)}</span></th>
        <td class="matrix__cell" data-label="Cursos">${member.coursePoints}</td>
        ${eventCells}
        <td class="matrix__cell matrix__total" data-label="Total">${member.totalPoints}</td>
        <td class="matrix__cell matrix__total" data-label="Percentual">${member.percentage}%</td>
        <td class="matrix__cell" data-label="Faixa"><span class="band band--${member.band}">${bandLabel(member.band)}</span></td>
        <td class="matrix__cell matrix__letter" data-label="Carta">${letterCell(member)}</td>
    `;

    return row;
}

/**
 * Corpo da matriz para o recorte atual dos filtros. Cabeçalho, legenda e
 * indicadores continuam falando do ano inteiro — só a lista de cooperados
 * é que se estreita.
 */
function renderMatrixBody(report, filteredMembers, filtering) {
    const body = document.querySelector("[data-matrix-body]");
    const events = report.events ?? [];
    const allMembers = report.members ?? [];

    body.innerHTML = "";

    if (filteredMembers.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.className = "matrix__empty-row";
        cell.colSpan = events.length + 6;
        cell.textContent = "Nenhum cooperado corresponde aos filtros.";
        row.appendChild(cell);
        body.appendChild(row);
    } else {
        const fragment = document.createDocumentFragment();
        filteredMembers.forEach(member => fragment.appendChild(buildRow(member, events)));
        body.appendChild(fragment);
    }

    document.querySelector("[data-table-count]").textContent = filtering
        ? `${filteredMembers.length} de ${allMembers.length} cooperados`
        : (allMembers.length === 1 ? "1 cooperado ativo" : `${allMembers.length} cooperados ativos`);
}

function renderMatrix(report) {
    const events = report.events ?? [];

    renderHead(events);

    document.querySelector("[data-matrix-caption]").textContent =
        `Percentual sobre os ${report.maxPossiblePoints} pontos possíveis em ${report.year}.`;

    // Ano sem evento continua sendo uma matriz válida, só que com a coluna de
    // cursos sozinha. Sem o aviso, pareceria defeito.
    document.querySelector("[data-no-events-note]").hidden = events.length > 0;

    populateEventFilter(events);
    applyFilters();
}

/* =========================================================================
   Cartas do ano: coluna da matriz, contagem e zip
   ========================================================================= */

const ZIP_LABEL = "Baixar cartas do ano (.zip)";
const PDF_LABEL = "Baixar PDF";

function plural(count, singular, pluralForm) {
    return `${count} ${count === 1 ? singular : pluralForm}`;
}

// Folha com "+": ainda não há carta. Folha com check: carta salva.
const LETTER_PENDING_ICON = `
    <svg class="letter-action__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M9.25 1.75H4.5a1.25 1.25 0 0 0-1.25 1.25v10A1.25 1.25 0 0 0 4.5 14.25h7a1.25 1.25 0 0 0 1.25-1.25V5.25L9.25 1.75Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M8 7v4.5M5.75 9.25h4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;

const LETTER_SAVED_ICON = `
    <svg class="letter-action__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M9.25 1.75H4.5a1.25 1.25 0 0 0-1.25 1.25v10A1.25 1.25 0 0 0 4.5 14.25h7a1.25 1.25 0 0 0 1.25-1.25V5.25L9.25 1.75Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="m5.5 9.25 1.75 1.75 3.25-3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;

// O updatedAt é um instante (com hora); o formatDate da matriz só entende data.
function formatSavedAt(instant) {
    const date = new Date(instant);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR");
}

/**
 * Botão da carta na linha. Um botão só, que é ao mesmo tempo a ação e o estado:
 * a marca "Pendente" ao lado sumia ao salvar, a célula encolhia e o botão
 * mudava de lugar em relação às outras linhas.
 */
function letterCell(member) {
    const saved = lettersByMember.has(member.id);
    const name = escapeHtml(member.name);

    const savedAt = saved ? formatSavedAt(lettersByMember.get(member.id)) : "";
    const title = saved
        ? (savedAt ? `Carta salva em ${savedAt}` : "Carta salva")
        : "Carta pendente: benefícios ainda não lançados";

    const verb = saved ? "Abrir" : "Lançar";
    const otherVerb = saved ? "Lançar" : "Abrir";
    const stateText = saved ? "salva" : "pendente";

    return `
        <button type="button"
                class="btn btn--secondary letter-action letter-action--${saved ? "saved" : "pending"}"
                data-letter-open="${member.id}" aria-haspopup="dialog" title="${title}">
            ${saved ? LETTER_SAVED_ICON : LETTER_PENDING_ICON}
            <span class="letter-action__label" data-reserve="${otherVerb}"><span>${verb}</span></span><span
                class="visually-hidden"> a carta de ${name}, ${stateText}</span>
        </button>
    `;
}

/**
 * Conta só as cartas de quem está na matriz: a carta salva de alguém desativado
 * depois não entra no zip, então também não pode entrar na contagem.
 */
function updateLettersSummary() {
    const members = currentReport?.members ?? [];
    const saved = members.filter(member => lettersByMember.has(member.id)).length;
    const pending = members.length - saved;

    document.querySelector("[data-letters-count]").textContent =
        `${plural(saved, "carta salva", "cartas salvas")} · ${plural(pending, "pendente", "pendentes")}`;

    document.querySelector("[data-letters-zip]").disabled = saved === 0;
}

async function handleZipDownload(event) {
    const button = event.currentTarget;
    const year = currentYear;

    button.disabled = true;
    button.textContent = "Gerando cartas…";

    // O lote gera um PDF por cooperado no servidor; sem aviso o botão parado
    // parece travado.
    notifyInfo("Gerando as cartas do ano. Com muitos cooperados isso leva alguns instantes.");

    try {
        const result = await downloadFile(`${LETTERS_URL}/${year}/pdf`, `pontuacao-premiada-${year}.zip`);
        if (!result) return;

        if (!result.ok) {
            notifyError(result.message || "Não foi possível gerar as cartas do ano. Tente de novo.");
        }
    } catch (error) {
        notifyError("Não foi possível conectar ao servidor. Tente de novo.");
        console.error(error);
    } finally {
        button.textContent = ZIP_LABEL;
        updateLettersSummary();
    }
}

/* =========================================================================
   Modal da carta
   ========================================================================= */

/** O que o modal aberto está editando. */
const letterState = {
    member: null,   // linha da matriz do cooperado
    year: null,     // ano-base em que o modal foi aberto
    sequence: 0,    // muda a cada abertura e fechamento; resposta de outra abertura é descartada
    order: [],      // ids das opções marcadas, na ordem em que saem na frase
    saved: false,   // já existe carta salva no servidor
    dirty: false,   // há alteração que ainda não foi salva
};

const letterElements = () => ({
    modal: document.querySelector("[data-letter-modal]"),
    form: document.querySelector("[data-letter-form]"),
    subtitle: document.querySelector("[data-letter-subtitle]"),
    fields: document.querySelector("[data-letter-fields]"),
    legend: document.querySelector("[data-letter-legend]"),
    options: document.querySelector("[data-letter-options]"),
    retired: document.querySelector("[data-letter-retired]"),
    complement: document.querySelector("[data-letter-complement]"),
    complementCount: document.querySelector("[data-letter-complement-count]"),
    preview: document.querySelector("[data-letter-preview]"),
    previewNote: document.querySelector("[data-letter-preview-note]"),
    error: document.querySelector("[data-letter-error]"),
    status: document.querySelector("[data-letter-status]"),
    pdf: document.querySelector("[data-letter-pdf]"),
    save: document.querySelector("[data-letter-save]"),
});

function showFooterMessage(element, message) {
    element.textContent = message;
    element.classList.remove("is-hidden");
}

function clearFooterMessages() {
    const {error, status} = letterElements();

    [error, status].forEach(element => {
        element.textContent = "";
        element.classList.add("is-hidden");
    });
}

/** O catálogo muda raramente: uma chamada na primeira abertura serve à sessão toda. */
async function loadBenefitOptions() {
    if (benefitOptions) return benefitOptions;

    const result = await apiRequest(OPTIONS_URL);
    if (!result) return null;

    if (!result.ok) {
        throw new Error(result.body?.message || `A API respondeu ${result.status}`);
    }

    benefitOptions = result.body ?? [];
    return benefitOptions;
}

function optionRow(optionId) {
    return letterElements().options.querySelector(`[data-option-id="${optionId}"]`);
}

function renderOptions(options) {
    const list = letterElements().options;

    if (options.length === 0) {
        list.innerHTML = `<li class="letter-options__empty">Nenhum benefício ativo no catálogo.</li>`;
        return;
    }

    list.innerHTML = options
        .map(option => {
            const quantity = option.requiresQuantity
                ? `
                    <span class="letter-option__quantity" hidden>
                        <label class="visually-hidden" for="carta-quantidade-${option.id}">
                            Quantidade de ${escapeHtml(option.label)}
                        </label>
                        <input class="input letter-option__input" type="number"
                               id="carta-quantidade-${option.id}" min="1" max="${QUANTITY_MAX}" step="1"
                               inputmode="numeric" placeholder="Qtd." data-option-quantity>
                    </span>`
                : "";

            return `
                <li class="letter-option" data-option-id="${option.id}">
                    <span class="letter-option__order tabular" data-option-order aria-hidden="true"></span>
                    <label class="check letter-option__check">
                        <input type="checkbox" data-option-check>
                        <span>${escapeHtml(option.label)}</span>
                    </label>
                    ${quantity}
                </li>
            `;
        })
        .join("");
}

/** Numeração, destaque e campo de quantidade seguem a ordem de marcação. */
function syncOptionRows() {
    letterElements().options.querySelectorAll("[data-option-id]").forEach(row => {
        const position = letterState.order.indexOf(Number(row.dataset.optionId));
        const selected = position >= 0;

        row.classList.toggle("is-selected", selected);
        row.querySelector("[data-option-order]").textContent = selected ? `${position + 1}º` : "";

        const quantity = row.querySelector(".letter-option__quantity");
        if (quantity) quantity.hidden = !selected;
    });
}

function updateComplementCount() {
    const {complement, complementCount} = letterElements();
    complementCount.textContent = `${complement.value.length} de ${COMPLEMENT_MAX_LENGTH} caracteres`;
}

/** A frase vem pronta do servidor; o prefixo é o mesmo texto fixo do PDF. */
function setPreview(letter) {
    const {preview} = letterElements();

    if (!letter) {
        preview.textContent = "A frase aparece aqui depois de salvar.";
        preview.classList.add("is-empty");
        return;
    }

    preview.textContent = `Seus benefícios para o ano de ${letter.benefitsYear} serão: ${letter.benefitsSentence}`;
    preview.classList.remove("is-empty");
}

/** O PDF sai da versão salva: com alteração pendente, baixar daria a carta antiga. */
function syncPdfButton() {
    letterElements().pdf.disabled = !letterState.saved || letterState.dirty;
}

function markDirty() {
    const {previewNote, status} = letterElements();

    letterState.dirty = true;

    previewNote.textContent = letterState.saved
        ? "Alteração ainda não salva: a frase acima e o PDF são da última versão salva."
        : "Salve para ver a frase e liberar o PDF.";
    previewNote.hidden = false;

    status.classList.add("is-hidden");
    syncPdfButton();
}

function applySavedLetter(letter, options) {
    const {complement, retired} = letterElements();
    const active = new Set(options.map(option => option.id));

    letter.items
        .filter(item => active.has(item.optionId))
        .forEach(item => {
            const row = optionRow(item.optionId);
            row.querySelector("[data-option-check]").checked = true;

            const quantity = row.querySelector("[data-option-quantity]");
            if (quantity && item.quantity != null) quantity.value = item.quantity;

            letterState.order.push(item.optionId);
        });

    // Item salvo cuja opção foi desativada não tem checkbox para voltar: avisa
    // em vez de sumir calado, porque salvar de novo vai tirá-lo da carta.
    const retiredItems = letter.items.filter(item => !active.has(item.optionId));

    if (retiredItems.length > 0) {
        retired.textContent = "Saem da carta ao salvar de novo, porque a opção foi desativada: "
            + retiredItems.map(item => item.renderedText).join("; ") + ".";
        retired.hidden = false;
    }

    complement.value = letter.complement ?? "";
    letterState.saved = true;
    setPreview(letter);
}

async function openLetterModal(memberId) {
    const member = (currentReport?.members ?? []).find(row => row.id === memberId);
    if (!member) return;

    const elements = letterElements();
    const sequence = ++letterState.sequence;
    const year = currentYear;

    Object.assign(letterState, {member, year, order: [], saved: false, dirty: false});

    clearFooterMessages();
    elements.subtitle.textContent =
        `${member.name} · ano-base ${year} · ${member.percentage}% (${bandLabel(member.band)})`;
    elements.legend.textContent = `Benefícios para ${year + 1}`;
    elements.options.innerHTML = `<li class="letter-options__empty">Carregando…</li>`;
    elements.retired.hidden = true;
    elements.complement.value = "";
    elements.previewNote.hidden = true;
    elements.fields.disabled = true;
    elements.complement.disabled = true;
    elements.save.disabled = true;
    elements.pdf.disabled = true;

    updateComplementCount();
    setPreview(null);

    elements.modal.showModal();

    try {
        const [options, letter] = await Promise.all([
            loadBenefitOptions(),
            apiRequest(`${LETTERS_URL}/${year}/members/${member.id}`),
        ]);

        // Fechado ou reaberto para outro cooperado enquanto esperava
        if (sequence !== letterState.sequence) return;
        if (!options || !letter) return;

        if (!letter.ok) {
            throw new Error(letter.body?.message || `A API respondeu ${letter.status}`);
        }

        renderOptions(options);

        // 204: ainda não há carta, então ela nasce com o complemento do modelo
        if (letter.status === 204 || !letter.body) {
            elements.complement.value = DEFAULT_COMPLEMENT;
        } else {
            applySavedLetter(letter.body, options);
        }

        syncOptionRows();
        updateComplementCount();

        elements.fields.disabled = false;
        elements.complement.disabled = false;
        elements.save.disabled = options.length === 0;
        syncPdfButton();
    } catch (error) {
        if (sequence !== letterState.sequence) return;

        showFooterMessage(elements.error, "Não foi possível carregar a carta. Feche e tente de novo.");
        console.error(error);
    }
}

function handleOptionChange(event) {
    const check = event.target.closest("[data-option-check]");

    if (check) {
        const row = check.closest("[data-option-id]");
        const optionId = Number(row.dataset.optionId);

        letterState.order = letterState.order.filter(id => id !== optionId);
        if (check.checked) letterState.order.push(optionId);

        syncOptionRows();

        // Quem marca uma opção com quantidade vai digitar o número em seguida
        if (check.checked) row.querySelector("[data-option-quantity]")?.focus();
    }

    event.target.removeAttribute("aria-invalid");
    markDirty();
}

/** Monta os itens na ordem da frase; devolve null depois de apontar o erro. */
function collectItems() {
    const {error} = letterElements();
    const items = [];

    for (const optionId of letterState.order) {
        const option = benefitOptions.find(candidate => candidate.id === optionId);
        let quantity = null;

        if (option.requiresQuantity) {
            const input = optionRow(optionId).querySelector("[data-option-quantity]");
            const value = Number(input.value);

            if (input.value === "" || !Number.isInteger(value) || value < 1 || value > QUANTITY_MAX) {
                showFooterMessage(error, `Informe a quantidade de "${option.label}", de 1 a ${QUANTITY_MAX}.`);
                input.setAttribute("aria-invalid", "true");
                input.focus();
                return null;
            }

            quantity = value;
        }

        items.push({optionId, quantity});
    }

    if (items.length === 0) {
        showFooterMessage(error, "Marque pelo menos um benefício.");
        return null;
    }

    return items;
}

async function handleLetterSubmit(event) {
    event.preventDefault();

    const elements = letterElements();
    const {member, year, sequence} = letterState;
    if (!member) return;

    clearFooterMessages();

    const items = collectItems();
    if (!items) return;

    elements.save.disabled = true;

    try {
        const result = await apiRequest(`${LETTERS_URL}/${year}/members/${member.id}`, {
            method: "PUT",
            body: {items, complement: elements.complement.value},
        });
        if (!result) return;
        if (sequence !== letterState.sequence) return;

        if (!result.ok) {
            showFooterMessage(elements.error, result.body?.message || "Não foi possível salvar a carta. Tente de novo.");
            return;
        }

        letterState.saved = true;
        letterState.dirty = false;

        setPreview(result.body);
        elements.previewNote.hidden = true;
        showFooterMessage(elements.status, "Carta salva.");

        // A linha sai de "pendente" e a contagem do zip acompanha, sem recarregar a matriz
        if (year === currentYear) {
            lettersByMember.set(member.id, result.body.updatedAt);
            applyFilters();
            updateLettersSummary();
        }
    } catch (error) {
        showFooterMessage(elements.error, "Não foi possível conectar ao servidor. Tente de novo.");
        console.error(error);
    } finally {
        elements.save.disabled = false;
        syncPdfButton();
    }
}

async function handleLetterPdf() {
    const elements = letterElements();
    const {member, year} = letterState;
    if (!member) return;

    clearFooterMessages();

    elements.pdf.disabled = true;
    elements.pdf.textContent = "Gerando PDF…";

    try {
        const result = await downloadFile(`${LETTERS_URL}/${year}/members/${member.id}/pdf`, `pontuacao-${year}.pdf`);
        if (!result) return;

        // Com o modal aberto o toast ficaria atrás dele: a recusa vai para o rodapé
        if (!result.ok) {
            showFooterMessage(elements.error, result.message || "Não foi possível gerar o PDF da carta.");
        }
    } catch (error) {
        showFooterMessage(elements.error, "Não foi possível conectar ao servidor. Tente de novo.");
        console.error(error);
    } finally {
        elements.pdf.textContent = PDF_LABEL;
        syncPdfButton();
    }
}

function initLetters() {
    const elements = letterElements();
    if (!elements.modal) return;

    // Um ouvinte no <tbody> cobre todas as linhas, inclusive as refeitas pelos filtros
    document.querySelector("[data-matrix-body]").addEventListener("click", event => {
        const button = event.target.closest("[data-letter-open]");
        if (button) openLetterModal(Number(button.dataset.letterOpen));
    });

    document.querySelector("[data-letters-zip]").addEventListener("click", handleZipDownload);

    elements.options.addEventListener("change", handleOptionChange);
    elements.options.addEventListener("input", event => {
        if (event.target.matches("[data-option-quantity]")) {
            event.target.removeAttribute("aria-invalid");
            markDirty();
        }
    });

    elements.complement.addEventListener("input", () => {
        updateComplementCount();
        markDirty();
    });

    elements.form.addEventListener("submit", handleLetterSubmit);
    elements.pdf.addEventListener("click", handleLetterPdf);

    elements.modal.querySelectorAll("[data-modal-close]").forEach(button => {
        button.addEventListener("click", () => elements.modal.close());
    });

    // Fechar invalida qualquer resposta ainda em voo para este modal
    elements.modal.addEventListener("close", () => {
        // Salvar refaz a linha, e o botão que abriu o modal sai da página: o
        // <dialog> não tem para onde devolver o foco e ele cairia no <body>.
        const opener = letterState.member
            && document.querySelector(`[data-letter-open="${letterState.member.id}"]`);
        if (opener && !opener.contains(document.activeElement)) opener.focus();

        letterState.sequence++;
        letterState.member = null;
    });
}

/* =========================================================================
   Carga
   ========================================================================= */

async function loadReport() {
    const reportBlock = document.querySelector("[data-report]");
    const emptyState = document.querySelector("[data-empty-state]");

    const sequence = ++loadSequence;
    const year = currentYear;

    try {
        // Matriz e cartas do mesmo ano, juntas: a coluna "Carta" e a contagem do
        // zip não podem falar de um ano enquanto as linhas falam de outro.
        const [result, letters] = await Promise.all([
            apiRequest(`${REPORT_URL}?year=${year}`),
            apiRequest(`${LETTERS_URL}?year=${year}`),
        ]);

        // Outra carga começou enquanto esta esperava: esta resposta é de um ano antigo.
        if (sequence !== loadSequence) return;

        if (!result || !letters) return;

        if (!result.ok) {
            throw new Error(result.body?.message || `A API respondeu ${result.status}`);
        }

        if (!letters.ok) {
            throw new Error(letters.body?.message || `A API respondeu ${letters.status}`);
        }

        const report = result.body;
        currentReport = report;
        lettersByMember = new Map((letters.body ?? []).map(letter => [letter.memberId, letter.updatedAt]));

        fillYearFilter(report.availableYears);

        const hasMembers = (report.members ?? []).length > 0;

        // Só agora, com a resposta em mãos, dá para afirmar que não há cooperado
        // ativo nenhum.
        emptyState.hidden = hasMembers;
        reportBlock.hidden = !hasMembers;

        if (!hasMembers) return;

        updateSummary(report);
        renderBandLegend(report);
        populateBandFilter(report.bands);
        renderMatrix(report);
        updateLettersSummary();
    } catch (error) {
        if (sequence !== loadSequence) return;

        // Falha de rede não é "nenhum cooperado cadastrado": os dois blocos
        // continuam ocultos para a tela não mentir sobre o estado do cadastro.
        currentReport = null;
        lettersByMember = new Map();
        emptyState.hidden = true;
        reportBlock.hidden = true;

        notifyError("Não foi possível carregar a matriz de pontuação. Atualize a página.");
        console.error(error);
    }
}

/* =========================================================================
   Ligação
   ========================================================================= */

function initYearFilter() {
    const select = document.querySelector("[data-year-filter]");
    if (!select) return;

    select.addEventListener("change", () => {
        currentYear = Number(select.value);
        loadReport();
    });
}

function initFilters() {
    const filters = document.querySelector("[data-table-filters]");
    if (!filters) return;

    // Um ouvinte na barra inteira cobre os quatro campos: "input" pega a busca
    // por nome a cada tecla, "change" pega os três selects.
    filters.addEventListener("input", applyFilters);
    filters.addEventListener("change", applyFilters);

    document.querySelector("[data-filter-clear]").addEventListener("click", () => {
        Object.values(filterElements()).forEach(element => {
            element.value = "";
        });

        applyFilters();
    });
}

function init() {
    initYearFilter();
    initFilters();
    initLetters();
    loadReport();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init();
}
