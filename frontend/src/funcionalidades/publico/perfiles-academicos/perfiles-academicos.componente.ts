import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { UsuarioServicio } from '../../../core/servicios/usuario.servicio';
import { PdfPerfilServicio } from '../../../core/servicios/pdf-perfil.servicio';

@Component({
  selector: 'app-perfiles-academicos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './perfiles-academicos.componente.html',
  styleUrl: './perfiles-academicos.componente.css'
})
export class PerfilesAcademicosComponente implements OnInit {
  terminoBusqueda: string = '';
  menuOrdenarAbierto: boolean = false;
  opcionesExpandidas: boolean = true;

  perfiles: any[] = [];
  perfilesFiltrados: any[] = [];

  modalPerfilAbierto: boolean = false;
  cargandoPerfil: boolean = false;
  perfilSeleccionadoDetalle: any = null;

  constructor(
    private usuarioServicio: UsuarioServicio,
    private pdfPerfilServicio: PdfPerfilServicio
  ) {}

  ngOnInit(): void {
    this.cargarPerfiles();
  }

  cargarPerfiles(): void {
    this.usuarioServicio.obtenerPerfilesAcademicosPublicos().subscribe({
      next: (res) => {
        if (res.exito) {
          this.perfiles = res.datos.map((p: any, index: number) => ({ ...p, _index: index }));
          this.perfilesFiltrados = [...this.perfiles];
          this.ordenarPerfilesArray();
        }
      },
      error: (err) => {
        console.error('Error al cargar perfiles académicos', err);
      }
    });
  }

  filtrarPerfiles(): void {
    if (!this.terminoBusqueda || this.terminoBusqueda.trim() === '') {
      this.perfilesFiltrados = [...this.perfiles];
    } else {
      const cleanString = (str: string) =>
        (str || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

      const cleanQuery = cleanString(this.terminoBusqueda);
      const queryWords = cleanQuery.split(/\s+/).filter(w => w.length > 0);

      this.perfilesFiltrados = this.perfiles.filter(perfil => {
        const cleanItem = cleanString(
          (perfil.nombres || '') + ' ' +
          (perfil.apellidos || '') + ' ' +
          (perfil.carrera || '') + ' ' +
          (perfil.correo || '') + ' ' +
          (perfil.cedula || '')
        );
        return queryWords.every(word => cleanItem.includes(word));
      });
    }
    this.ordenarPerfilesArray();
  }

  ordenarPor = {
    fecha: true,
    nombres: false,
    apellidos: false,
    insignias: false
  };

  get mostrarTextoOrdenamiento(): boolean {
    const activeFilters = Object.keys(this.ordenarPor).filter(k => (this.ordenarPor as any)[k]);
    if (activeFilters.length === 1 && activeFilters[0] === 'fecha') return true;
    return false;
  }

  toggleOrdenar(): void {
    this.menuOrdenarAbierto = !this.menuOrdenarAbierto;
  }

  toggleOpciones(): void {
    this.menuOrdenarAbierto = false;
    this.opcionesExpandidas = !this.opcionesExpandidas;
    this.ordenarPerfilesArray();
  }

  toggleFecha(): void {
    this.ordenarPor.fecha = !this.ordenarPor.fecha;
    this.ordenarPerfilesArray();
  }

  toggleNombres(): void {
    this.ordenarPor.nombres = !this.ordenarPor.nombres;
    this.ordenarPerfilesArray();
  }

  toggleApellidos(): void {
    this.ordenarPor.apellidos = !this.ordenarPor.apellidos;
    this.ordenarPerfilesArray();
  }

  toggleInsignias(): void {
    this.ordenarPor.insignias = !this.ordenarPor.insignias;
    this.ordenarPerfilesArray();
  }

  ordenarPerfilesArray(): void {
    const direction = this.opcionesExpandidas ? 1 : -1;
    this.perfilesFiltrados.sort((a, b) => {
      
      if (this.ordenarPor.fecha) {
        const fechaA = a.ultima_actualizacion_perfil ? new Date(a.ultima_actualizacion_perfil).getTime() : 0;
        const fechaB = b.ultima_actualizacion_perfil ? new Date(b.ultima_actualizacion_perfil).getTime() : 0;
        const diff = fechaA - fechaB;
        if (diff !== 0) return diff * direction;
      }

      if (this.ordenarPor.nombres) {
        const comp = (a.nombres || '').localeCompare(b.nombres || '', 'es', { sensitivity: 'base' });
        if (comp !== 0) return comp * direction;
      }

      if (this.ordenarPor.apellidos) {
        const comp = (a.apellidos || '').localeCompare(b.apellidos || '', 'es', { sensitivity: 'base' });
        if (comp !== 0) return comp * direction;
      }

      if (this.ordenarPor.insignias) {
        const insA = a.n_insignias || 0;
        const insB = b.n_insignias || 0;
        const diff = insA - insB;
        if (diff !== 0) return diff * direction;
      }

      // Fallback: orden de inserción de la base de datos
      return (a._index - b._index) * direction;
    });
  }

  // ── Modal Perfil Detallado ──

  abrirModalPerfil(id: number): void {
    this.cargandoPerfil = true;
    this.modalPerfilAbierto = true;
    this.perfilSeleccionadoDetalle = null;

    this.usuarioServicio.obtenerPerfilAcademicoPublicoPorId(id).subscribe({
      next: (res) => {
        if (res.exito) {
          this.perfilSeleccionadoDetalle = res.datos;
        }
        this.cargandoPerfil = false;
      },
      error: (err) => {
        console.error('Error al cargar detalle del perfil:', err);
        this.cargandoPerfil = false;
        // Podríamos cerrar la modal o mostrar un error
      }
    });
  }

  cerrarModalPerfil(): void {
    this.modalPerfilAbierto = false;
    this.perfilSeleccionadoDetalle = null;
  }

  get insigniasSeleccionadasPorArea(): { area: string, insignias: any[] }[] {
    if (!this.perfilSeleccionadoDetalle || !this.perfilSeleccionadoDetalle.insignias) return [];
    
    const agrupado = new Map<string, any[]>();
    for (const ins of this.perfilSeleccionadoDetalle.insignias) {
      const area = ins.area || 'Sin área';
      if (!agrupado.has(area)) {
        agrupado.set(area, []);
      }
      agrupado.get(area)!.push(ins);
    }
    return Array.from(agrupado.entries()).map(([area, insignias]) => ({ area, insignias }));
  }

  // ── Descarga del perfil académico en PDF ──

  async descargarPerfilAcademico() {
    if (!this.perfilSeleccionadoDetalle) return;

    const detalle = this.perfilSeleccionadoDetalle;
    const insignias = (detalle.insignias || []).map((ins: any) => ({
      id_global: ins.id_global,
      microcredencial: ins.microcredencial || 'Sin nombre',
      area: ins.area || 'Sin área',
      png_baked_url: ins.png_baked_url
    }));

    await this.pdfPerfilServicio.generarPdfPerfil({
      nombres: detalle.nombres || '',
      apellidos: detalle.apellidos || '',
      carrera: detalle.carrera,
      correo: detalle.correo,
      cedula: detalle.cedula,
      telefono: detalle.telefono,
      foto_url: detalle.foto_url,
      descripcion: detalle.descripcion,
      agrupar_insignias: !!detalle.agrupar_insignias,
      insignias
    });
  }
}
