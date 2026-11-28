package com.patrick.fintech.loan_backend.service;

import com.patrick.fintech.loan_backend.model.*;
import com.patrick.fintech.loan_backend.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Qualifier;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.time.LocalDateTime;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Captures request metadata where the request context is available.
 * Business actions write in the caller's transaction. Authentication audits
 * pass a captured snapshot to the application executor.
 */
@Service
@Slf4j
public class AuditService {

    private final UserRepository     userRepository;
    private final AuditPersistenceService persistenceService;

    private final Executor auditExecutor;

    public AuditService(UserRepository userRepository, AuditPersistenceService persistenceService,
                        @Qualifier("loansaasAsyncExecutor") Executor auditExecutor) {
        this.userRepository = userRepository;
        this.persistenceService = persistenceService;
        this.auditExecutor = auditExecutor;
    }

    // ---- Public API (unchanged signatures — all existing call sites keep working) ----

    public void log(Organization org, User user, String action,
                     String entityType, String entityId, String description) {
        log(org, user, action, entityType, entityId, description, null, null);
    }

    public void log(Organization org, User user, String action,
                     String entityType, String entityId, String description,
                     String before, String after) {
        log(org, user, action, entityType, entityId, description, before, after, null);
    }

    /** Same as above, but lets the caller pin an exact module/page name (e.g. "Authentication")
     *  instead of relying on the entityType -> module derivation in AuditPersistenceService. */
    public void log(Organization org, User user, String action,
                     String entityType, String entityId, String description,
                     String before, String after, String module) {
        User actor = user != null ? user : safeResolveCurrentUser();
        String ip  = extractIp();
        String ua  = extractUserAgent();
        Long orgId   = org   != null ? org.getId()   : null;
        Long actorId = actor != null ? actor.getId() : null;
        persistenceService.persist(orgId, actorId, action, entityType, entityId, description, before, after, ip, ua, module, LocalDateTime.now(), extractDeviceLabel());
    }

    // ---- Synchronous capture (must run on the calling/request thread, where
    //      SecurityContextHolder / RequestContextHolder ThreadLocals are populated) ----

    /** Best-effort — returns null in any context without an authenticated request (public endpoints, scheduled jobs, seeders). */
    private User safeResolveCurrentUser() {
        try {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())) return null;
            return userRepository.findByEmail(auth.getName()).orElse(null);
        } catch (Exception e) {
            return null;
        }
    }

    private HttpServletRequest currentRequest() {
        try {
            ServletRequestAttributes attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            return attrs != null ? attrs.getRequest() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private String extractIp() {
        HttpServletRequest req = currentRequest();
        if (req == null) return null;
        String remote = req.getRemoteAddr();
        String realIp = req.getHeader("X-Real-IP");
        if (remote != null && remote.matches("(?i)[0-9a-f:.]+")
                && realIp != null && realIp.length() <= 45 && realIp.matches("(?i)[0-9a-f:.]+")) {
            try {
                var peer = java.net.InetAddress.getByName(remote);
                if (peer.isSiteLocalAddress() || peer.isLoopbackAddress() || peer.isLinkLocalAddress()) {
                    return java.net.InetAddress.getByName(realIp).getHostAddress();
                }
            } catch (java.net.UnknownHostException ignored) {
                // The socket address remains available if the proxy header is invalid.
            }
        }
        return req.getRemoteAddr();
    }

    private String extractUserAgent() {
        HttpServletRequest req = currentRequest();
        String userAgent = req != null ? req.getHeader("User-Agent") : null;
        return userAgent == null || userAgent.length() <= 500 ? userAgent : userAgent.substring(0, 500);
    }
    private String extractDeviceLabel() {
        HttpServletRequest request = currentRequest();
        String header = request == null ? null : request.getHeader("X-Audit-Device-Label");
        if (header == null || header.length() > 720) return null;
        try {
            String label = java.net.URLDecoder.decode(header, java.nio.charset.StandardCharsets.UTF_8).strip();
            if (label.isBlank() || label.length() > 60 || label.codePoints().anyMatch(
                    character -> Character.isISOControl(character)
                            || Character.getType(character) == Character.FORMAT
                            || Character.getType(character) == Character.SURROGATE
                            || character == 0xfffd)) {
                return null;
            }
            return label;
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    /**
     * Authentication-only audit path for latency-sensitive login operations.
     *
     * Request metadata is captured on the request thread. The database write
     * then runs on the application async executor and uses the audit
     * persistence service's transaction.
     */
    public void logAuthenticationAsync(Organization org, User user, String action,
                                        String entityType, String entityId, String description,
                                        String before, String after, String module) {
        Long orgId = org != null ? org.getId() : null;
        Long actorId = user != null ? user.getId() : null;
        String ip = extractIp();
        String userAgent = extractUserAgent();
        LocalDateTime timestamp = LocalDateTime.now();
        String deviceLabel = extractDeviceLabel();
        try {
            auditExecutor.execute(() -> {
                try {
                    persistenceService.persist(orgId, actorId, action, entityType, entityId,
                            description, before, after, ip, userAgent, module, timestamp, deviceLabel);
                } catch (RuntimeException failure) {
                    log.error("Authentication audit write failed: action={}, entityId={}", action, entityId, failure);
                }
            });
        } catch (RejectedExecutionException failure) {
            log.error("Authentication audit queue is full: action={}, entityId={}", action, entityId, failure);
        }
    }
}
