import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { ServicioToken } from '../servicios/token.servicio';

export const interceptorAutenticacion: HttpInterceptorFn = (req, next) => {
  const servicioToken = inject(ServicioToken);
  const router = inject(Router);
  const token = servicioToken.obtenerToken();

  if (!token) {
    return next(req);
  }

  const reqClonada = req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`
    }
  });

  // El servidor envía un token nuevo cuando un Administrador cambió los roles del usuario
  const sincronizarSesion = (respuesta: HttpResponse<unknown> | HttpErrorResponse) => {
    // Ignorar respuestas de una sesión que ya se cerró o se renovó
    if (servicioToken.obtenerToken() !== token) return;

    if (respuesta instanceof HttpErrorResponse && respuesta.error?.codigo === 'CUENTA_INACTIVA') {
      servicioToken.eliminarToken();
      router.navigate(['/autenticacion/iniciar-sesion']);
      return;
    }

    const tokenRenovado = respuesta.headers.get('X-Token-Renovado');
    if (tokenRenovado && !servicioToken.renovarToken(tokenRenovado)) {
      // Perdió el rol en uso: la ruta raíz lo lleva al panel de un rol vigente
      router.navigate(['/']);
    }
  };

  return next(reqClonada).pipe(
    tap({
      next: (evento) => {
        if (evento instanceof HttpResponse) sincronizarSesion(evento);
      },
      error: (error) => {
        if (error instanceof HttpErrorResponse) sincronizarSesion(error);
      }
    })
  );
};
