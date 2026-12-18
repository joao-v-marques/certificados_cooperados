package com.joao_v_marques.certificados_cooperados.service;

import com.joao_v_marques.certificados_cooperados.dto.BenefitOptionResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterItemRequest;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterItemResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterRequest;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterSummaryResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusPointsReportResponse;
import com.joao_v_marques.certificados_cooperados.entity.BenefitOption;
import com.joao_v_marques.certificados_cooperados.entity.BonusLetter;
import com.joao_v_marques.certificados_cooperados.entity.BonusLetterItem;
import com.joao_v_marques.certificados_cooperados.entity.CooperativeMember;
import com.joao_v_marques.certificados_cooperados.entity.User;
import com.joao_v_marques.certificados_cooperados.repository.BenefitOptionRepository;
import com.joao_v_marques.certificados_cooperados.repository.BonusLetterRepository;
import com.joao_v_marques.certificados_cooperados.repository.CooperativeMemberRepository;
import com.joao_v_marques.certificados_cooperados.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class BonusLetterService {

    private static final int MAX_ITEMS = 10;
    private static final int MAX_COMPLEMENT_LENGTH = 300;

    private final BonusLetterRepository bonusLetterRepository;
    private final BenefitOptionRepository benefitOptionRepository;
    private final CooperativeMemberRepository cooperativeMemberRepository;
    private final UserRepository userRepository;
    private final BonusPointsService bonusPointsService;

    public BonusLetterService(BonusLetterRepository bonusLetterRepository,
                              BenefitOptionRepository benefitOptionRepository,
                              CooperativeMemberRepository cooperativeMemberRepository,
                              UserRepository userRepository,
                              BonusPointsService bonusPointsService) {
        this.bonusLetterRepository = bonusLetterRepository;
        this.benefitOptionRepository = benefitOptionRepository;
        this.cooperativeMemberRepository = cooperativeMemberRepository;
        this.userRepository = userRepository;
        this.bonusPointsService = bonusPointsService;
    }

    // A parte manual de uma carta, já pronta para o PDF
    public record LetterContent(Integer memberId, String benefitsSentence) {
    }

    // Tudo o que o PDF precisa do banco: a matriz do ano e as cartas salvas
    public record PdfData(BonusPointsReportResponse report, List<LetterContent> letters) {
    }

    // Leitura do PDF numa transação só, devolvendo DTOs: a renderização acontece depois, fora
    // dela, para não segurar conexão do pool enquanto o lote inteiro é gerado.
    // memberId nulo traz as cartas do ano todo, numa consulta só (nunca uma por cooperado).
    @Transactional(readOnly = true)
    public PdfData loadPdfData(int year, Integer memberId) {

        // Os números vêm sempre da matriz: a carta nunca recalcula pontuação
        BonusPointsReportResponse report = bonusPointsService.findReport(year);

        List<BonusLetter> letters = (memberId != null)
                ? bonusLetterRepository.findWithItemsByMemberAndYear(memberId, year).stream().toList()
                : bonusLetterRepository.findAllWithItemsByYear(year);

        List<LetterContent> contents = letters.stream()
                .map(letter -> new LetterContent(letter.getCooperativeMember().getId(), sentenceOf(letter)))
                .toList();

        return new PdfData(report, contents);
    }

    @Transactional(readOnly = true)
    public List<BenefitOptionResponse> findOptions() {
        return benefitOptionRepository.findActiveOrderBySortOrder().stream()
                .map(option -> new BenefitOptionResponse(
                        option.getId(),
                        option.getLabel(),
                        option.getTextTemplate(),
                        option.isRequiresQuantity()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<BonusLetterSummaryResponse> findSummary(int year) {

        BaseYearPolicy.validate(year);

        return bonusLetterRepository.findSummaryByYear(year).stream()
                .map(letter -> new BonusLetterSummaryResponse(letter.getCooperativeMemberId(), letter.getUpdatedAt()))
                .toList();
    }

    // Vazio quando o cooperado ainda não tem carta no ano: não é erro, é carta nova para a tela
    @Transactional(readOnly = true)
    public Optional<BonusLetterResponse> find(int year, Integer memberId) {

        BaseYearPolicy.validate(year);

        return bonusLetterRepository.findWithItemsByMemberAndYear(memberId, year)
                .map(letter -> toResponse(letter, memberId));
    }

    // Upsert: cria a carta do ano ou substitui a existente inteira. Duas pessoas salvando a mesma
    // carta ao mesmo tempo: vale a última, o que é aceitável para um texto que se revisa antes de imprimir.
    @Transactional
    public BonusLetterResponse save(int year, Integer memberId, BonusLetterRequest request, Integer currentUserId) {

        BaseYearPolicy.validate(year);

        CooperativeMember member = cooperativeMemberRepository.findById(memberId)
                .orElseThrow(() -> new IllegalArgumentException("Cooperado não encontrado."));

        // A carta sai do relatório da matriz, que só tem os ativos: salvar para inativo seria carta impossível de gerar
        if (!member.isActive()) {
            throw new IllegalArgumentException("O cooperado " + member.getName() + " está inativo.");
        }

        List<BonusLetterItemRequest> items = request.items();

        if (items == null || items.isEmpty()) {
            throw new IllegalArgumentException("Escolha pelo menos um benefício.");
        }

        if (items.size() > MAX_ITEMS) {
            throw new IllegalArgumentException("Escolha no máximo " + MAX_ITEMS + " benefícios.");
        }

        String complement = normalizeComplement(request.complement());

        Map<Integer, BenefitOption> options = loadOptions(items);

        List<String> renderedTexts = items.stream()
                .map(item -> renderItem(item, options.get(item.optionId())))
                .toList();

        User updatedBy = userRepository.findById(currentUserId)
                .orElseThrow(() -> new IllegalStateException("Usuário responsável não encontrado."));

        BonusLetter letter = bonusLetterRepository.findWithItemsByMemberAndYear(memberId, year)
                .orElse(null);

        if (letter == null) {
            letter = new BonusLetter();
            letter.setCooperativeMember(member);
            letter.setBaseYear(year);
        } else {
            // O flush apaga os itens antigos já agora: o Hibernate executa os inserts antes dos
            // deletes, e as posições novas bateriam nas antigas na uq_bonus_letter_item_position
            letter.getItems().clear();
            bonusLetterRepository.flush();
        }

        letter.setComplement(complement);
        letter.setUpdatedBy(updatedBy);
        letter.setUpdatedAt(OffsetDateTime.now());

        for (int position = 0; position < items.size(); position++) {
            BonusLetterItemRequest itemRequest = items.get(position);

            BonusLetterItem item = new BonusLetterItem();
            item.setBonusLetter(letter);
            item.setBenefitOption(options.get(itemRequest.optionId()));
            item.setQuantity(itemRequest.quantity());
            item.setRenderedText(renderedTexts.get(position));
            item.setPosition(position);

            letter.getItems().add(item);
        }

        bonusLetterRepository.save(letter);

        return toResponse(letter, memberId);
    }

    // Uma consulta só para as opções da carta inteira, conferindo existência, situação e repetição
    private Map<Integer, BenefitOption> loadOptions(List<BonusLetterItemRequest> items) {

        Set<Integer> seen = new HashSet<>();

        for (BonusLetterItemRequest item : items) {
            if (item == null || item.optionId() == null) {
                throw new IllegalArgumentException("Informe o benefício de cada item.");
            }
            if (!seen.add(item.optionId())) {
                throw new IllegalArgumentException("O mesmo benefício foi escolhido mais de uma vez.");
            }
        }

        Map<Integer, BenefitOption> options = benefitOptionRepository.findAllById(seen).stream()
                .collect(Collectors.toMap(BenefitOption::getId, Function.identity()));

        // A opção desativada continua nas cartas antigas, mas não entra numa gravação nova
        boolean anyMissing = seen.stream()
                .map(options::get)
                .anyMatch(option -> option == null || !option.isActive());

        if (anyMissing) {
            throw new IllegalArgumentException("Algum benefício escolhido não existe ou foi desativado.");
        }

        return options;
    }

    private String renderItem(BonusLetterItemRequest item, BenefitOption option) {

        Integer quantity = item.quantity();

        if (option.isRequiresQuantity()) {
            if (quantity == null) {
                throw new IllegalArgumentException("Informe a quantidade de \"" + option.getLabel() + "\".");
            }
            if (quantity < 1 || quantity > BenefitTextPolicy.MAX_QUANTITY) {
                throw new IllegalArgumentException("A quantidade de \"" + option.getLabel()
                        + "\" deve estar entre 1 e " + BenefitTextPolicy.MAX_QUANTITY + ".");
            }
        } else if (quantity != null) {
            throw new IllegalArgumentException("O benefício \"" + option.getLabel() + "\" não usa quantidade.");
        }

        return BenefitTextPolicy.render(option.getTextTemplate(), quantity);
    }

    private String normalizeComplement(String complement) {

        if (complement == null || complement.isBlank()) {
            return null;
        }

        String trimmed = complement.trim();

        if (trimmed.length() > MAX_COMPLEMENT_LENGTH) {
            throw new IllegalArgumentException(
                    "O complemento deve ter no máximo " + MAX_COMPLEMENT_LENGTH + " caracteres.");
        }

        return trimmed;
    }

    // Recebe o memberId à parte para não inicializar o proxy LAZY do cooperado só pelo id
    private BonusLetterResponse toResponse(BonusLetter letter, Integer memberId) {

        List<BonusLetterItemResponse> items = letter.getItems().stream()
                .map(item -> new BonusLetterItemResponse(
                        item.getBenefitOption().getId(),
                        item.getQuantity(),
                        item.getRenderedText(),
                        item.getPosition()))
                .toList();

        return new BonusLetterResponse(
                memberId,
                letter.getBaseYear(),
                letter.getBaseYear() + 1,
                items,
                letter.getComplement(),
                sentenceOf(letter),
                letter.getUpdatedAt()
        );
    }

    // Mesma frase na resposta da tela e no PDF
    static String sentenceOf(BonusLetter letter) {
        return BenefitTextPolicy.sentence(
                letter.getItems().stream().map(BonusLetterItem::getRenderedText).toList(),
                letter.getComplement());
    }
}
