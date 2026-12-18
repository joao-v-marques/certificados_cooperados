package com.joao_v_marques.certificados_cooperados.service;

import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberCourseResponse;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberDeactivateRequest;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberRequest;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberResponse;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberYearDetailResponse;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMemberYearSummaryResponse;
import com.joao_v_marques.certificados_cooperados.dto.CooperativeMembersYearReportResponse;
import com.joao_v_marques.certificados_cooperados.entity.CooperativeMember;
import com.joao_v_marques.certificados_cooperados.entity.Generation;
import com.joao_v_marques.certificados_cooperados.entity.Race;
import com.joao_v_marques.certificados_cooperados.repository.CooperativeMemberRepository;
import com.joao_v_marques.certificados_cooperados.repository.CourseRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.Year;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

@Service
public class CooperativeMemberService {

    private final CooperativeMemberRepository cooperativeMemberRepository;
    private final CourseRepository courseRepository;

    public CooperativeMemberService(CooperativeMemberRepository cooperativeMemberRepository,
                                    CourseRepository courseRepository) {
        this.cooperativeMemberRepository = cooperativeMemberRepository;
        this.courseRepository = courseRepository;
    }

    // GET de todos os cooperative members cadastrados no sistema
    @Transactional(readOnly = true)
    public List<CooperativeMemberResponse> findAll() {
        return cooperativeMemberRepository.findAll()
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CooperativeMemberResponse> findAllActive() {
        return cooperativeMemberRepository.findActiveOrderByName()
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public CooperativeMembersYearReportResponse findYearReport(int year) {

        BaseYearPolicy.validate(year);

        int currentYear = Year.now().getValue();

        LocalDate start = BaseYearPolicy.start(year);
        LocalDate end = BaseYearPolicy.end(year);

        Map<Integer, YearTotals> totalsByMember = new HashMap<>();

        courseRepository.findMemberMinutesByCompletionDateBetween(start, end)
                .forEach(course -> totalsByMember
                        .computeIfAbsent(course.getCooperativeMemberId(), id -> new YearTotals())
                        .add(course.getTotalMinutes(), course.getCooperativism()));

        List<CooperativeMember> activeMembers = cooperativeMemberRepository.findActiveOrderByName();

        List<CooperativeMemberYearSummaryResponse> members = new ArrayList<>(activeMembers.size());

        int membersWithoutCourses = 0;
        int membersWhoReachedGoal = 0;
        int membersTrainedInCooperativism = 0;

        for (CooperativeMember member : activeMembers) {
            // Sem lançamento no ano o cooperado nem aparece no mapa: entra zerado.
            YearTotals totals = totalsByMember.getOrDefault(member.getId(), YearTotals.EMPTY);

            boolean goalReached = CoursePointsPolicy.goalReached(totals.points);

            if (totals.courses == 0) {
                membersWithoutCourses++;
            }
            if (goalReached) {
                membersWhoReachedGoal++;
            }
            if (totals.hasCooperativism) {
                membersTrainedInCooperativism++;
            }

            members.add(new CooperativeMemberYearSummaryResponse(
                    member.getId(),
                    member.getName(),
                    member.getEmail(),
                    totals.courses,
                    totals.minutes,
                    totals.points,
                    goalReached,
                    totals.hasCooperativism
            ));
        }

        return new CooperativeMembersYearReportResponse(
                year,
                CoursePointsPolicy.ANNUAL_GOAL_POINTS,
                activeMembers.size(),
                membersWithoutCourses,
                membersWhoReachedGoal,
                membersTrainedInCooperativism,
                availableYears(year, currentYear),
                members
        );
    }

    private List<Integer> availableYears(int requestedYear, int currentYear) {
        return Stream.concat(courseRepository.findDistinctCompletionYears().stream(),
                        Stream.of(currentYear, requestedYear))
                .filter(year -> year >= BaseYearPolicy.MIN_YEAR && year <= currentYear)
                .distinct()
                .sorted(Comparator.reverseOrder())
                .toList();
    }

    @Transactional(readOnly = true)
    public CooperativeMemberYearDetailResponse findYearDetail(Integer memberId, int year) {

        BaseYearPolicy.validate(year);

        CooperativeMember member = cooperativeMemberRepository.findById(memberId)
                .orElseThrow(() -> new IllegalArgumentException("Cooperado não encontrado."));

        List<CourseRepository.MemberCourseDetail> found = courseRepository
                .findDetailsByMemberAndCompletionDateBetween(memberId, BaseYearPolicy.start(year), BaseYearPolicy.end(year));

        List<CooperativeMemberCourseResponse> courses = new ArrayList<>(found.size());

        int totalMinutes = 0;
        int totalPoints = 0;

        for (CourseRepository.MemberCourseDetail course : found) {
            int points = CoursePointsPolicy.pointsOf(course.getTotalMinutes());

            totalMinutes += course.getTotalMinutes();
            totalPoints += points;

            courses.add(new CooperativeMemberCourseResponse(
                    course.getId(),
                    course.getTitle(),
                    course.getTotalMinutes(),
                    course.getCompletionDate(),
                    course.getCooperativism(),
                    points,
                    course.getCertificateId(),
                    course.getCertificateFilename()
            ));
        }

        return new CooperativeMemberYearDetailResponse(
                member.getId(),
                member.getName(),
                member.getEmail(),
                member.isActive(),
                member.getCreatedAt(),
                year,
                CoursePointsPolicy.ANNUAL_GOAL_POINTS,
                courses.size(),
                totalMinutes,
                totalPoints,
                CoursePointsPolicy.goalReached(totalPoints),
                courses
        );
    }

    // Acumulador do agrupamento em memória: cursos, carga horária, pontos e cooperativismo de um cooperado no ano.
    private static final class YearTotals {

        // Compartilhado por todos cooperado sem lançamento no ano; nunca recebe add.
        private static final YearTotals EMPTY = new YearTotals();

        private int courses;

        // Soma dos minutos, e não dos pontos: a pontuação é por faixa de
        // duração (ver CoursePointsPolicy), então ela não permite voltar à
        // carga horária real de quem quiser saber quantas horas foram feitas.
        private int minutes;

        private int points;

        // Verdadeiro a partir do primeiro curso de cooperativismo; não volta.
        private boolean hasCooperativism;

        private void add(int totalMinutes, boolean cooperativism) {
            courses++;
            minutes += totalMinutes;
            points += CoursePointsPolicy.pointsOf(totalMinutes);
            hasCooperativism |= cooperativism;
        }
    }

    // POST de um novo CooperativeMember
    @Transactional
    public CooperativeMemberResponse create(CooperativeMemberRequest request) {

        String name = request.name().trim();

        String email = StringUtils.hasText(request.email()) ? request.email().trim() : null;

        if (cooperativeMemberRepository.existsByNameIgnoreCase(name)) {
            throw new IllegalArgumentException("Já existe um cooperado com esse nome.");
        }
        if (email != null && cooperativeMemberRepository.existsByEmailIgnoreCase(email)) {
            throw new IllegalArgumentException("Já existe um cooperado com esse email.");
        }

        // Regra entre dois campos, por isso não cabe numa anotação do request.
        // O banco tem a mesma checagem (V10), mas lá a recusa viraria um 409 genérico.
        if (!request.admissionDate().isAfter(request.birthDate())) {
            throw new IllegalArgumentException("A data de admissão precisa ser posterior à data de nascimento.");
        }

        // Montar a entidade, um dto nunca vira entidade sozinho
        CooperativeMember cooperativeMember = new CooperativeMember();
        cooperativeMember.setName(name);
        cooperativeMember.setEmail(email);
        cooperativeMember.setBirthDate(request.birthDate());
        cooperativeMember.setAdmissionDate(request.admissionDate());
        cooperativeMember.setPcd(Boolean.TRUE.equals(request.isPcd()));
        cooperativeMember.setRace(request.race());
        // exclusionDate fica nula: cooperado nasce ativo e só ganha a data ao ser desativado

        CooperativeMember saved = cooperativeMemberRepository.save(cooperativeMember);

        // Retorna a entidade dto de Request para Response e retorna no banco
        return toResponse(saved);
    }

    // PUT de um cooperado já existente
    @Transactional
    public CooperativeMemberResponse update(Integer id, CooperativeMemberRequest request) {

        // Validar se o cooperado editado realmente existe
        CooperativeMember cooperativeMember = cooperativeMemberRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("O cooperado que tentou editar não existe."));

        String name = request.name().trim();

        String email = StringUtils.hasText(request.email()) ? request.email().trim() : null;

        // O IdNot evita que o próprio cooperado se rejeite quando nome ou email não mudam
        if (cooperativeMemberRepository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw new IllegalArgumentException("Já existe um cooperado com esse nome.");
        }
        if (email != null && cooperativeMemberRepository.existsByEmailIgnoreCaseAndIdNot(email, id)) {
            throw new IllegalArgumentException("Já existe um cooperado com esse email.");
        }

        // Mesma regra entre campos do create
        if (!request.admissionDate().isAfter(request.birthDate())) {
            throw new IllegalArgumentException("A data de admissão precisa ser posterior à data de nascimento.");
        }

        // Só acontece no update: cooperado desativado já tem exclusionDate gravada.
        // O banco também barra (V10), mas lá a recusa viraria um 409 genérico.
        LocalDate exclusionDate = cooperativeMember.getExclusionDate();
        if (exclusionDate != null && request.admissionDate().isAfter(exclusionDate)) {
            throw new IllegalArgumentException("A data de admissão não pode ser posterior à data de exclusão do cooperado.");
        }

        // Atualizando entidade já existente; isActive e exclusionDate não mudam aqui
        cooperativeMember.setName(name);
        cooperativeMember.setEmail(email);
        cooperativeMember.setBirthDate(request.birthDate());
        cooperativeMember.setAdmissionDate(request.admissionDate());
        cooperativeMember.setPcd(Boolean.TRUE.equals(request.isPcd()));
        cooperativeMember.setRace(request.race());

        return toResponse(cooperativeMember);
    }

    // PATCH para desativar um cooperado (soft delete), gravando a data de exclusão informada
    @Transactional
    public CooperativeMemberResponse deactivate(Integer id, CooperativeMemberDeactivateRequest request) {

        // Com trava: um segundo pedido simultâneo espera este commitar e cai no "já está inativo"
        CooperativeMember cooperativeMember = cooperativeMemberRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new IllegalArgumentException("O cooperado com esse ID não existe."));

        // Recusa em vez de repetir: uma segunda desativação sobrescreveria a data de exclusão original
        if (!cooperativeMember.isActive()) {
            throw new IllegalArgumentException("O cooperado já está inativo.");
        }

        // Admissão pode ser nula em cadastro antigo; aí não há com o que comparar.
        // O banco também barra (V10), mas lá a recusa viraria um 409 genérico.
        LocalDate admissionDate = cooperativeMember.getAdmissionDate();
        if (admissionDate != null && request.exclusionDate().isBefore(admissionDate)) {
            throw new IllegalArgumentException("A data de exclusão não pode ser anterior à data de admissão do cooperado.");
        }

        cooperativeMember.setActive(false);
        cooperativeMember.setExclusionDate(request.exclusionDate());

        return toResponse(cooperativeMember);
    }

    // PATCH para reativar um cooperado
    @Transactional
    public CooperativeMemberResponse reactivate(Integer id) {

        // Mesma trava da desativação, para a troca de situação nunca cruzar com outra
        CooperativeMember cooperativeMember = cooperativeMemberRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new IllegalArgumentException("O cooperado com esse ID não existe."));

        if (cooperativeMember.isActive()) {
            throw new IllegalArgumentException("O cooperado já está ativo.");
        }

        // A data de exclusão precisa sair junto: o banco não aceita cooperado ativo com ela (V10)
        cooperativeMember.setActive(true);
        cooperativeMember.setExclusionDate(null);

        return toResponse(cooperativeMember);
    }

    private CooperativeMemberResponse toResponse(CooperativeMember cooperativeMember) {
        Race race = cooperativeMember.getRace();
        Generation generation = cooperativeMember.getGeneration().orElse(null);

        return new CooperativeMemberResponse(
                cooperativeMember.getId(),
                cooperativeMember.getName(),
                cooperativeMember.getEmail(),
                cooperativeMember.getCreatedAt(),
                cooperativeMember.isActive(),
                cooperativeMember.getBirthDate(),
                cooperativeMember.getAdmissionDate(),
                cooperativeMember.getExclusionDate(),
                cooperativeMember.isPcd(),
                race,
                race != null ? race.getLabel() : null,
                generation,
                generation != null ? generation.getLabel() : null
        );
    }
}
