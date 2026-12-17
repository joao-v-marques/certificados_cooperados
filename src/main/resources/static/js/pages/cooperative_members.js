/**
 * Página de cooperados: lista os cadastrados e cadastra novos por um modal.
 *
 * Contrato com o HTML (data-*):
 *   [data-open-member-modal]  botão do cabeçalho que abre o modal de cadastro
 *   [data-member-modal]       <dialog> do cadastro
 *   [data-member-form]        formulário dentro do modal, submit interceptado
 *   [data-form-error]         recusa que não é de campo, no rodapé do modal
 *   [data-form-submit]        botão de cadastrar
 *   [data-modal-close]        qualquer botão que fecha o modal em que está
 *   [data-date-readout]       campo de data com leitura ao vivo ("birth" ou
 *                             "admission"), escrita em [data-readout-for]
 *   [data-empty-state]        bloco de "nenhum cooperado cadastrado"
 *
 * Por id: tbodyCooperativeMembers, cardCooperativeMembersQtd e os pares
 * campo/erro listados em FIELDS (nome, email, raça, nascimento, admissão, PCD).
 *
 * O sucesso sai em toast (ver utils/notyf.js). Com o modal aberto o toast
 * ficaria atrás dele, então a recusa vai para o rodapé do modal, e o que é de
 * um campo continua no <p class="field__error"> dele.
 */

import {dismissNotifications, notifyError, notifySuccess} from "../utils/notyf.js";

const API_URL = "/certificados-cooperados/api/v1/cooperative-members";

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
const GENERATIONS = [
    {lastYear: 1945, label: "Geração silenciosa"},
    {lastYear: 1964, label: "Baby Boomer"},
    {lastYear: 1980, label: "Geração X"},
    {lastYear: 1996, label: "Millennial (Geração Y)"},
    {lastYear: 2012, label: "Geração Z"},
    {lastYear: Infinity, label: "Geração Alpha"},
];

function generationOf(birthIso) {
    const year = Number(birthIso.slice(0, 4));
    return GENERATIONS.find(generation => year <= generation.lastYear).label;
}

// Acima disso a idade quase certamente é erro de digitação no ano.
const MAX_PLAUSIBLE_AGE = 110;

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

    const years = fullYearsBetween(value, today);
    return years < 1 ? "Menos de 1 ano de cooperativa" : `${pluralYears(years)} de cooperativa`;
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
   Listagem
   ========================================================================= */

// Poular tabela de cooperados cadastrados
async function populateCooperativeMembersTable() {
    const tbodyCooperativeMembers = document.getElementById("tbodyCooperativeMembers");
    const emptyState = document.querySelector("[data-empty-state]");

    tbodyCooperativeMembers.innerHTML = ``;

    const cooperativeMembersFragment = document.createDocumentFragment();

    let cooperativeMembersQtd = 0;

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

        cooperativeMembers.forEach(cooperativeMember => {
            cooperativeMembersQtd++;

            const isActive = cooperativeMember.isActive;

            const badgeClass = isActive ? "badge--success" : "badge--negative";
            const badgeLabel = isActive ? "Ativo" : "Inativo";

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
            `;

            cooperativeMembersFragment.appendChild(trCooperativeMembers);
        });

        const cooperativeMembersCard = document.getElementById("cardCooperativeMembersQtd");
        cooperativeMembersCard.innerText = cooperativeMembersQtd;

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
   Cadastro (POST)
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
    }

    return errors;
}

async function postCooperativeMember(payload) {
    return fetch(API_URL, {
        method: "POST",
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
        const response = await postCooperativeMember(payload);

        // Sessão expirada no meio do cadastro: o entryPoint responde 401 e a
        // página de login mostra o aviso.
        if (response.status === 401) {
            window.location.href = "login";
            return;
        }

        const body = await response.json().catch(() => null);

        // O corpo da recusa é sempre {message, fields}: `fields` vem preenchido
        // na validação das anotações e vazio na regra de negócio (nome ou
        // e-mail repetido, admissão antes do nascimento).
        if (!response.ok) {
            showModalError(errorElement, body?.message || "Não foi possível cadastrar o cooperado. Tente de novo.");
            focusField(showFieldErrors(body?.fields ?? {}));
            return;
        }

        // Fechar antes de avisar: com o <dialog> na top layer, o toast
        // desenhado embaixo dele passaria despercebido. E limpar só agora:
        // fechado sem cadastrar, o modal guarda o rascunho.
        form.reset();
        modal.close();
        dismissNotifications();
        notifySuccess(`${body?.name ?? "O cooperado"} foi cadastrado e já pode receber lançamento de curso.`);

        // A lista só é recarregada depois do 201, para não mostrar um cooperado
        // que o backend recusou.
        await populateCooperativeMembersTable();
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

function openMemberModal() {
    const modal = document.querySelector("[data-member-modal]");
    const form = modal.querySelector("[data-member-form]");

    // A recusa do envio anterior não vale para o que vier agora; os erros de
    // campo ficam, porque descrevem o rascunho que continua preenchido.
    clearModalError(form.querySelector("[data-form-error]"));

    // O limite das datas acompanha o dia: a página pode ficar aberta de um dia
    // para o outro.
    document.getElementById("cooperado-nascimento").max = yesterdayIso();
    document.getElementById("cooperado-admissao").max = todayIso();
    updateAllReadouts();

    modal.showModal();
    document.getElementById("cooperado-nome").focus();
}

function initCooperativeMemberModal() {
    const modal = document.querySelector("[data-member-modal]");
    const form = document.querySelector("[data-member-form]");
    const openButton = document.querySelector("[data-open-member-modal]");
    if (!modal || !form || !openButton) return;

    openButton.addEventListener("click", openMemberModal);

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
   Ligação
   ========================================================================= */

function init() {
    initCooperativeMemberModal();
    populateCooperativeMembersTable();
}

// Rodar tudo
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init(); // DOM já está pronto para rodar
}
