/** "HIDROGENACION (H-1, H-2, H-3)" → { name: "HIDROGENACION", detail: "H-1, H-2, H-3" }. */
export function splitPlantName(planta = "") {
  const [, name = planta, detail = ""] = String(planta).match(/^(.*?)\s*\((.+)\)$/) || [];
  return { name, detail };
}

/** Reactores de la vista, para la etiqueta pequeña sobre el título ("PLANTA · H-1, H-2, H-3"). */
export function PlantDetail({ planta, className = "" }) {
  const { detail } = splitPlantName(planta);
  if (!detail) return null;
  return <span className={`ml-1.5 text-gray-600 dark:text-gray-300 ${className}`}>{detail}</span>;
}

/**
 * Nombre de la vista de planta. `inlineDetailClass` controla los reactores junto al nombre
 * (p. ej. "xl:hidden" cuando en pantalla grande van en la etiqueta); `null` los oculta.
 */
export default function PlantTitle({ planta, inlineDetailClass = "" }) {
  const { name, detail } = splitPlantName(planta);
  return (
    <>
      {name}
      {detail && inlineDetailClass !== null && (
        <span className={`ml-1.5 text-[0.72em] font-bold tracking-normal text-gray-500 dark:text-gray-400 ${inlineDetailClass}`}>{detail}</span>
      )}
    </>
  );
}
