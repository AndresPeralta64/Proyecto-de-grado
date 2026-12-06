import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable, catchError, map, of } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class InsigniaServicio {
  private apiUrl = `${environment.urlBackend}/insignias`;

  constructor(private http: HttpClient) {}

  emitirInsignias(idMicrocredencial: number, receptoresIds: number[]): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/emitir`, {
      idMicrocredencial,
      receptoresIds
    });
  }

  consultarEstadoEmision(idTrabajo: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/estado-emision/${idTrabajo}`);
  }

  obtenerHistorial(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/historial`);
  }

  obtenerHistorialReceptor(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/historial-receptor`);
  }

  obtenerHistorialGeneral(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/historial-general`);
  }

  revocarInsignia(idInsignia: number, justificacion: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/revocar/${idInsignia}`, { justificacion });
  }

  obtenerReceptoresConInsignia(idMicrocredencial: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/receptores-con-insignia/${idMicrocredencial}`);
  }

  obtenerInsigniaPublica(idGlobal: string): Observable<any> {
    return this.http.get<any>(`${environment.urlBackend}/public/insignia/${idGlobal}`);
  }

  verificarInsigniaPublica(idGlobal: string): Observable<any> {
    return this.http.get<any>(`${environment.urlBackend}/public/verificar/${idGlobal}`);
  }

  verificarEstadoEnlacePublico(
    insignia: any,
    idRespaldo = ''
  ): Observable<{ tipo: 'exito' | 'error'; mensaje: string }> {
    const idGlobal = this.extraerIdGlobal(insignia) || idRespaldo;
    if (!idGlobal) {
      return of({
        tipo: 'error',
        mensaje: 'Insignia digital inválida porque no cumple los parámetros del estándar Open Badges 3.0'
      });
    }

    return this.verificarInsigniaPublica(idGlobal).pipe(
      map((res) => ({
        tipo: (res?.valido ? 'exito' : 'error') as 'exito' | 'error',
        mensaje:
          res?.mensaje ||
          (res?.valido
            ? 'Insignia digital válida, para más información consulte la pestaña recién abierta'
            : 'Insignia digital inválida porque no pudo verificarse su autenticidad criptográfica')
      })),
      catchError(() =>
        of({
          tipo: 'error' as const,
          mensaje: 'Insignia digital inválida porque no pudo verificarse su autenticidad criptográfica'
        })
      )
    );
  }

  extraerIdGlobal(insignia: any): string {
    if (insignia?.id_global) return String(insignia.id_global).trim();
    const url = insignia?.url_externo;
    if (typeof url !== 'string' || !url.trim()) return '';
    const partes = url.trim().split('/').filter(Boolean);
    return partes.length > 0 ? partes[partes.length - 1] : '';
  }

  private formatearSegmentoArchivo(valor?: string): string {
    return (valor || '')
      .trim()
      .replace(/[<>:"/\\|?*]+/g, '')
      .replace(/\s+/g, '_');
  }

  construirNombreArchivo(insignia: any, extension: 'png' | 'json'): string {
    const segmentos = [
      'Insignia',
      this.formatearSegmentoArchivo(insignia?.microcredencial),
      this.formatearSegmentoArchivo(insignia?.receptor_nombres),
      this.formatearSegmentoArchivo(insignia?.receptor_apellidos)
    ].filter((s) => s.length > 0);

    return `${segmentos.join('_')}.${extension}`;
  }
}
