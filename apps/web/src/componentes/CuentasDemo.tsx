import type { CuentaDemo } from 'compartido/cuentas';
import { useEffect, useState } from 'react';
import { listarCuentasDemo } from '../servicios/cuentas-demo.ts';
import { NOMBRE_ROL } from '../servicios/sesion.ts';

/** Datos de acceso, como texto que se puede seleccionar y copiar (CA-F01-07.1). Sin cuentas no muestra nada. */
export function VistaCuentasDemo({ cuentas }: { cuentas: readonly CuentaDemo[] }) {
  if (cuentas.length === 0) return null;
  return (
    <section>
      <h2>Cuentas de demo</h2>
      {cuentas.map(({ rol, email, clave }) => (
        <div key={email}>
          <h3>{NOMBRE_ROL[rol]}</h3>
          <dl>
            <dt>Email</dt>
            <dd>{email}</dd>
            <dt>Contraseña</dt>
            <dd>{clave}</dd>
          </dl>
        </div>
      ))}
    </section>
  );
}

/**
 * Cuentas de demo en el inicio de sesión (RF-F01-07). Solo aparecen si la API las devuelve: ni la espera ni un fallo se
 * muestran (CA-F01-07.4). Va al final de la página, para que al aparecer no desplace nada.
 */
export function CuentasDemo() {
  const [cuentas, setCuentas] = useState<readonly CuentaDemo[]>([]);

  useEffect(() => {
    let esVigente = true;
    void listarCuentasDemo().then((respuesta) => {
      if (esVigente) {
        setCuentas(respuesta);
      }
    });
    return () => {
      esVigente = false;
    };
  }, []);

  return <VistaCuentasDemo cuentas={cuentas} />;
}
