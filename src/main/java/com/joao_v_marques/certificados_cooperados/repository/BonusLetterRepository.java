package com.joao_v_marques.certificados_cooperados.repository;

import com.joao_v_marques.certificados_cooperados.entity.BonusLetter;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

public interface BonusLetterRepository extends JpaRepository<BonusLetter, Integer> {

    // Quem já tem carta salva no ano: a matriz usa para marcar quem ainda está pendente
    interface LetterSummary {
        Integer getCooperativeMemberId();
        OffsetDateTime getUpdatedAt();
    }

    @Query("""
            select l.cooperativeMember.id as cooperativeMemberId,
                   l.updatedAt as updatedAt
            from BonusLetter l
            where l.baseYear = :year
            """)
    List<LetterSummary> findSummaryByYear(@Param("year") int year);

    // Com os itens no mesmo select: a carta quase sempre é lida para montar a frase inteira
    @Query("""
            select distinct l from BonusLetter l
            left join fetch l.items
            where l.cooperativeMember.id = :memberId
              and l.baseYear = :year
            """)
    Optional<BonusLetter> findWithItemsByMemberAndYear(@Param("memberId") Integer memberId,
                                                       @Param("year") int year);

    // Lote do ano: uma consulta só para todas as cartas, nunca uma por cooperado
    @Query("""
            select distinct l from BonusLetter l
            left join fetch l.items
            where l.baseYear = :year
            """)
    List<BonusLetter> findAllWithItemsByYear(@Param("year") int year);
}
