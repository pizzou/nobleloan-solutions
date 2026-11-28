package com.patrick.fintech.loan_backend.repository;

import com.patrick.fintech.loan_backend.model.AuditLog;
import com.patrick.fintech.loan_backend.model.Organization;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {

    @org.springframework.data.jpa.repository.Query(
        "SELECT a FROM AuditLog a LEFT JOIN FETCH a.user WHERE a.organization = :org ORDER BY a.timestamp DESC")
    Page<AuditLog> findByOrganizationOrderByTimestampDesc(@org.springframework.data.repository.query.Param("org") Organization organization, Pageable pageable);
    // alias used in AuditController
    default Page<AuditLog> findByInstitutionOrderByTimestampDesc(Organization org, Pageable p) {
        return findByOrganizationOrderByTimestampDesc(org, p);
    }

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "user")
    @org.springframework.data.jpa.repository.Query("""
        SELECT a FROM AuditLog a LEFT JOIN a.user u
        WHERE a.organization = :org AND (
            :search = '' OR locate(:search, lower(coalesce(a.action, ''))) > 0
            OR locate(:search, lower(coalesce(a.module, ''))) > 0
            OR locate(:search, lower(coalesce(a.entityType, ''))) > 0
            OR locate(:search, lower(coalesce(a.entityId, ''))) > 0
            OR locate(:search, lower(coalesce(u.name, ''))) > 0
            OR locate(:search, lower(coalesce(a.ipAddress, ''))) > 0
            OR locate(:search, lower(coalesce(a.location, ''))) > 0
            OR locate(:search, lower(coalesce(a.operatingSystem, ''))) > 0
            OR locate(:search, lower(coalesce(a.browser, ''))) > 0
            OR locate(:search, lower(coalesce(a.deviceLabel, ''))) > 0
        )
        ORDER BY a.timestamp DESC, a.id DESC
        """)
    Page<AuditLog> searchOrganization(
            @org.springframework.data.repository.query.Param("org") Organization organization,
            @org.springframework.data.repository.query.Param("search") String search,
            Pageable pageable);

    java.util.Optional<AuditLog> findTopByOrderByIdDesc();
    java.util.List<AuditLog> findAllByOrderByIdAsc();
}
