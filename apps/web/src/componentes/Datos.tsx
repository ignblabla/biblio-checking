import estilos from './Datos.module.css';

export type Dato = { nombre: string; valor: string };

/** Datos en filas de nombre y valor (RF-F10-04). El valor es solo su texto: se puede seleccionar y copiar (CA-F01-07.1). */
export function Datos({ datos }: { datos: readonly Dato[] }) {
  return (
    <dl className={estilos.datos}>
      {datos.map(({ nombre, valor }) => (
        <div key={nombre} className={estilos.fila}>
          <dt>{nombre}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
