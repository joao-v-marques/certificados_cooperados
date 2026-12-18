package com.joao_v_marques.certificados_cooperados.repository;

import com.joao_v_marques.certificados_cooperados.entity.CooperativeMember;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface CooperativeMemberRepository extends JpaRepository<CooperativeMember, Integer> {

    boolean existsByNameIgnoreCase(String name);

    boolean existsByEmailIgnoreCase(String email);

    // Mesmas checagens no update, ignorando o próprio cooperado editado
    boolean existsByNameIgnoreCaseAndIdNot(String name, Integer id);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, Integer id);

    @Query("select m from CooperativeMember m where m.isActive = true order by m.name asc")
    List<CooperativeMember> findActiveOrderByName();

    // SELECT ... FOR UPDATE: segura a linha até o fim da transação, para que duas trocas de situação
    // simultâneas não passem as duas pela checagem de estado e uma grave por cima da outra
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from CooperativeMember m where m.id = :id")
    Optional<CooperativeMember> findByIdForUpdate(@Param("id") Integer id);
}
