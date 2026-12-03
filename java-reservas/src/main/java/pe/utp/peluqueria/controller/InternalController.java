package pe.utp.peluqueria.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.utp.peluqueria.dto.Dtos.*;
import pe.utp.peluqueria.exception.ApiException;
import pe.utp.peluqueria.service.CitaService;
import pe.utp.peluqueria.service.NotificacionService;

/**
 * API interna entre servicios (gateway Node.js → Java). No se publica en Internet: solo es alcanzable dentro de la red
 * de Docker y además exige la cabecera X-Internal-Key (comparación en tiempo constante).
 */
@RestController
@RequestMapping("/api/internal")
public class InternalController {
    private final String clave;
    private final CitaService citas;
    private final NotificacionService notificaciones;

    public InternalController(@Value("${app.internal-key}") String clave, CitaService citas, NotificacionService notificaciones) {
        this.clave = clave; this.citas = citas; this.notificaciones = notificaciones;
    }

    private void exigirClave(String recibida) {
        byte[] a = clave.getBytes(StandardCharsets.UTF_8);
        byte[] b = (recibida == null ? "" : recibida).getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(a, b)) throw new ApiException(HttpStatus.UNAUTHORIZED, "Clave interna inválida.");
    }

    @GetMapping("/citas/{id}")
    public CitaInternaDto cita(@RequestHeader(value = "X-Internal-Key", required = false) String k, @PathVariable Long id) {
        exigirClave(k);
        return citas.internaPorId(id);
    }

    @PostMapping("/citas/{id}/pagada")
    public CitaDto pagada(@RequestHeader(value = "X-Internal-Key", required = false) String k, @PathVariable Long id) {
        exigirClave(k);
        return citas.confirmarPorPago(id);
    }

    @GetMapping("/notificaciones/pendientes")
    public List<NotificacionDto> pendientes(@RequestHeader(value = "X-Internal-Key", required = false) String k) {
        exigirClave(k);
        return notificaciones.pendientes();
    }

    @PostMapping("/notificaciones/{id}/enviada")
    public ResponseEntity<Void> enviada(@RequestHeader(value = "X-Internal-Key", required = false) String k, @PathVariable Long id) {
        exigirClave(k);
        notificaciones.marcarEnviada(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/notificaciones/{id}/fallida")
    public ResponseEntity<Void> fallida(@RequestHeader(value = "X-Internal-Key", required = false) String k, @PathVariable Long id) {
        exigirClave(k);
        notificaciones.marcarFallida(id);
        return ResponseEntity.noContent().build();
    }
}
