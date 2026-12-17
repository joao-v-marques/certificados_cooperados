package com.joao_v_marques.certificados_cooperados.repository;

import com.joao_v_marques.certificados_cooperados.entity.CooperativeMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface CooperativeMemberRepository extends JpaRepository<CooperativeMember, Integer> {

    boolean existsByNameIgnoreCase(String name);

    boolean existsByEmailIgnoreCase(String email);

    // Mesmas checagens no update, ignorando o próprio cooperado editado
    boolean existsByNameIgnoreCaseAndIdNot(String name, Integer id);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, Integer id);

    @Query("select m from CooperativeMember m where m.isActive = true order by m.name asc")
    List<CooperativeMember> findActiveOrderByName();
}
