export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No se encontró el elemento ${id}.`);
  return element as T;
}
export function query<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`No se encontró el elemento ${selector}.`);
  return element;
}
export function all<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): NodeListOf<T> {
  return root.querySelectorAll<T>(selector);
}
export function controlTarget(event: Event): HTMLInputElement {
  if (!(event.target instanceof Element)) throw new Error('Elemento de interacción no disponible.');
  // Delegated events share name/value/type properties across form controls.
  return event.target as HTMLInputElement;
}
