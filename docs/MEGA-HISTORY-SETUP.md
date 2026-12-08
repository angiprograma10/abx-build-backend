# MEGA — historial persistente

El backend almacena el historial de trabajos en PostgreSQL. La conexión se realiza exclusivamente desde Render; el navegador nunca recibe la cadena de conexión.

## Activación en Render

1. Crea una base PostgreSQL administrada (por ejemplo, Neon o Render PostgreSQL).
2. Copia su cadena de conexión PostgreSQL privada/SSL.
3. En el servicio web de MEGA en Render, abre **Environment**.
4. Añade `DATABASE_URL` con la cadena de conexión. No la pegues en el sitio web, GitHub ni en mensajes públicos.
5. Guarda los cambios y permite que Render despliegue el backend.
6. Comprueba `https://abx-build-backend.onrender.com/health`. Debe mostrar `"historyDatabaseConfigured": true`. En los logs debe aparecer `[HISTORY] PostgreSQL listo`.

El backend crea automáticamente las tablas e índices `mega_conversations` y `mega_messages) al arrancar. No es necesario ejecutar SQL manualmente. Si el proveedor exige SSL, el adaptador usa SSL por defecto. Para un servidor PostgreSQL local se puede establecer `DATABASE_SSL=disable`.

## Qué se guarda

- Conversaciones y título de cada trabajo.
- Modelo MEGA seleccionado.
- Mensajes del usuario y respuestas de MEGA.
- Fecha de creación y última actualización.

El historial admite hasta 60 trabajos visibles y 80 mensajes por conversación. El sitio también conserva una copia de recuperación local en el navegador cuando la base de datos no está disponible.

## Privacidad y límites actuales

El sitio usa un identificador aleatorio persistido en el navegador, no una cuenta con contraseña ni un sistema de autenticación. El backend almacena un hash SHA-256 de ese identificador para separar historiales y nunca guarda el identificador original como propietario. El historial se recupera desde el mismo navegador/perfil; borrar los datos del navegador puede hacer que pierdas la clave de acceso al historial. No guardes secretos, contraseñas ni datos personales sensibles en las conversaciones.

Para convertir esto en cuentas multi-dispositivo habrá que añadir autenticación real (por ejemplo, proveedor OAuth) antes de exponer el servicio públicamente.
