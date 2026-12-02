"""
Obtiene el token de Garmin para que NuTracker pueda enviar rutinas y
recorridos a tu reloj. Se corre UNA vez en tu PC (dura ~1 año).

    pip install garth
    python tools/garmin_token.py

Te pide correo, contraseña y, si tienes verificación en dos pasos, el código.
La contraseña solo se usa aquí para iniciar sesión con Garmin: no se guarda
ni se envía a NuTracker. Al final imprime un texto (el token OAuth1): pégalo
en el Panel Garmin → Entrenador → "Conectar el reloj", o en la variable
GARMIN_OAUTH1 de Render.
"""
import getpass
import json
import sys

try:
    import garth
except ImportError:
    sys.exit("Falta la librería: corre primero  pip install garth")


def main():
    email = input("Correo de Garmin: ").strip()
    password = getpass.getpass("Contraseña (no se muestra): ")
    try:
        garth.login(email, password, prompt_mfa=lambda: input("Código de verificación de Garmin: ").strip())
    except Exception as e:  # credenciales malas, MFA, bloqueo temporal…
        sys.exit("No se pudo iniciar sesión en Garmin: %s" % e)

    t = garth.client.oauth1_token
    token = {"oauth_token": t.oauth_token, "oauth_token_secret": t.oauth_token_secret}
    if getattr(t, "mfa_token", None):
        token["mfa_token"] = t.mfa_token

    print("\n✅ Listo. Copia esta línea completa y pégala en NuTracker:\n")
    print(json.dumps(token))
    print("\n(Es como una llave de tu cuenta Garmin: no la compartas.)")


if __name__ == "__main__":
    main()
