/**
 * Fork : garde dans leur boîte les éléments qui y tiennent en entier. Ceux qui dépasseraient,
 * pris depuis la fin, sont masqués plutôt que coupés à mi-hauteur. Recalculé à chaque rendu
 * et à chaque changement de taille (rotation, ligne d’état, minuteur qui apparaît).
 */
import { useLayoutEffect, type RefObject } from 'react';

export function useFitItems(box: RefObject<HTMLElement | null>, selector: string): void {
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const fit = () => {
      const items = [...element.querySelectorAll<HTMLElement>(selector)];
      for (const item of items) item.style.removeProperty('display');
      for (
        let index = items.length - 1;
        index >= 0 && element.scrollHeight > element.clientHeight + 1;
        index--
      )
        items[index]!.style.display = 'none';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  });
}
