/**
 * Comportamento comum a todo modal da aplicação (<dialog class="modal">).
 *
 * Ligado uma vez pelo js/pages/shell.js, vale para qualquer modal de qualquer
 * tela sem que o JS da página precise fazer nada:
 *
 *   - Trava o scroll da página enquanto houver modal aberto. O <dialog> deixa
 *     o fundo inerte para clique e foco, mas não impede a roda do mouse de
 *     rolar a página atrás.
 *   - Fecha ao clicar no fundo escurecido, como o Esc. O clique passa pelo
 *     mesmo evento "cancel" do Esc: o modal que barra o Esc (aviso de
 *     responsabilidade, que só sai pelo "Eu concordo") também ignora o fundo.
 *
 * Contrato com o CSS: a classe `is-modal-open` no <html> e a variável
 * `--scroll-lock-gutter`, em components.css (seção MODAL).
 */

const root = document.documentElement;

const LOCK_CLASS = "is-modal-open";

/* =========================================================================
   Scroll travado
   ========================================================================= */

// Sem a barra de rolagem a página ganharia a largura dela e todo o conteúdo
// atrás do fundo pularia para o lado. A largura é medida antes de travar e
// devolvida como padding, para nada se mexer.
function syncScrollLock() {
    const anyOpen = document.querySelector("dialog.modal[open]") !== null;
    const locked = root.classList.contains(LOCK_CLASS);

    if (anyOpen === locked) return;

    if (anyOpen) {
        const gutter = window.innerWidth - root.clientWidth;
        root.style.setProperty("--scroll-lock-gutter", `${Math.max(gutter, 0)}px`);
        root.classList.add(LOCK_CLASS);
    } else {
        root.classList.remove(LOCK_CLASS);
        root.style.removeProperty("--scroll-lock-gutter");
    }
}

// Observa o atributo `open`, e não as chamadas de showModal()/close(): assim
// vale também para o modal fechado pelo Esc ou pelo próprio navegador, e para
// os que as páginas abrem sozinhas na carga.
function initScrollLock() {
    new MutationObserver(syncScrollLock).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["open"],
    });

    syncScrollLock();
}

/* =========================================================================
   Clique no fundo
   ========================================================================= */

// No fundo (::backdrop) o alvo do evento é o próprio <dialog>, mas o alvo
// também é ele num clique em área sua sem filho por cima. A posição fora da
// caixa do painel é o que separa um do outro.
function isOnBackdrop(dialog, event) {
    if (event.target !== dialog) return false;

    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom;
}

// Mesmo caminho do Esc: quem barra o "cancel" barra também o clique no fundo.
function requestClose(dialog) {
    const cancel = new Event("cancel", {cancelable: true});
    if (dialog.dispatchEvent(cancel)) dialog.close();
}

// O "click" de quem aperta dentro do painel, arrasta e solta no fundo (ao
// selecionar texto de um campo, por exemplo) chega com alvo no <dialog>, que
// é o ancestral comum dos dois pontos. Por isso o fechamento exige que o
// clique tenha começado no fundo, e não só terminado nele.
function initBackdropClose() {
    let pressedOnBackdrop = null;

    document.addEventListener("pointerdown", event => {
        const dialog = event.target;
        pressedOnBackdrop = dialog instanceof HTMLDialogElement
            && dialog.matches(".modal[open]")
            && isOnBackdrop(dialog, event)
            ? dialog
            : null;
    });

    document.addEventListener("click", event => {
        const dialog = pressedOnBackdrop;
        pressedOnBackdrop = null;

        if (dialog && dialog.open && isOnBackdrop(dialog, event)) requestClose(dialog);
    });
}

/* =========================================================================
   Ligação
   ========================================================================= */

export function initModals() {
    initScrollLock();
    initBackdropClose();
}
