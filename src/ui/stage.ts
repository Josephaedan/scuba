// The dive's own piece of the page: a shadow tree inside the host's element, holding the canvas and the
// message. Its styles stay inside it, and the host page's styles stay out.
import css from "./dive.css?inline";

export interface Stage {
  /** The element added to the host's element. It goes full screen with the dive. */
  outer: HTMLElement;
  root: ShadowRoot;
  /** Holds everything drawn. */
  box: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Shows a message over the scene. */
  showMessage(text: string): void;
  /** Fades the message out. */
  hideMessage(): void;
  /** Messages that stay on the screen, about data the dive could not use. */
  showNotices(messages: string[]): void;
  /** Takes the dive off the page. */
  remove(): void;
}

export function createStage(element: HTMLElement): Stage {
  // A name of its own, so that the host page's rules for div and the like do not reach it.
  const outer = document.createElement("scuba-dive");
  const root = outer.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const box = document.createElement("div");
  box.className = "box";
  const canvas = document.createElement("canvas");
  canvas.id = "c";
  canvas.setAttribute("aria-label", "3D underwater view");
  const message = document.createElement("div");
  message.id = "msg";
  message.className = "hud";
  message.setAttribute("role", "status");
  const notice = document.createElement("div");
  notice.id = "notice";
  notice.className = "hud off";
  notice.setAttribute("role", "status");
  box.append(canvas, notice, message);
  root.append(style, box);
  element.append(outer);
  let fading: ReturnType<typeof setTimeout> | undefined;
  return {
    outer,
    root,
    box,
    canvas,
    showMessage(text) {
      clearTimeout(fading); // a fade still under way must not hide this one
      message.style.opacity = "1";
      message.classList.remove("off");
      message.textContent = text;
    },
    hideMessage() {
      message.style.opacity = "0";
      clearTimeout(fading);
      fading = setTimeout(() => message.classList.add("off"), 650);
    },
    showNotices(messages) {
      notice.textContent = messages.join("\n");
      notice.classList.toggle("off", messages.length === 0);
    },
    remove() {
      outer.remove();
      // Chrome's style cache can keep a removed shadow tree (through the map's clip path), and with it every
      // button and the dive its listener holds: hundreds of megabytes a load. Emptied, it keeps nothing.
      root.replaceChildren();
    },
  };
}
