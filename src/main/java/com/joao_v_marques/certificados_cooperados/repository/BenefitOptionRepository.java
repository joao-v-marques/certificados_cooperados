package com.joao_v_marques.certificados_cooperados.repository;

import com.joao_v_marques.certificados_cooperados.entity.BenefitOption;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface BenefitOptionRepository extends JpaRepository<BenefitOption, Integer> {

    // O que o modal da carta oferece: a opção desativada some da tela, mas continua nas cartas já salvas
    @Query("select o from BenefitOption o where o.isActive = true order by o.sortOrder asc, o.id asc")
    List<BenefitOption> findActiveOrderBySortOrder();
}
