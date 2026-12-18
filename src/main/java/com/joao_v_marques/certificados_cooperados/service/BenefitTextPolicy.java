package com.joao_v_marques.certificados_cooperados.service;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class BenefitTextPolicy {

    // {n} é a quantidade informada; {n*K} é a quantidade vezes K ("{n} reuniões ({n*2} consultas)")
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{n(?:\\*(\\d+))?\\}");

    // Teto da quantidade de um item: um ano de dias é o maior número que faz sentido na carta
    public static final int MAX_QUANTITY = 365;

    private static final String ITEM_SEPARATOR = " + ";

    private BenefitTextPolicy() {
    }

    public static boolean hasPlaceholder(String template) {
        return PLACEHOLDER.matcher(template).find();
    }

    // Texto final de um item. Sem placeholder a quantidade é ignorada; com placeholder ela é obrigatória.
    public static String render(String template, Integer quantity) {

        Matcher matcher = PLACEHOLDER.matcher(template);

        if (!matcher.find()) {
            return template;
        }

        if (quantity == null) {
            // O service já barra isso pela requires_quantity; chegar aqui é catálogo mal configurado
            throw new IllegalStateException("Modelo de benefício com {n} sem quantidade: " + template);
        }

        matcher.reset();

        StringBuilder result = new StringBuilder();

        while (matcher.find()) {
            String factor = matcher.group(1);
            long value = (factor == null) ? quantity : (long) quantity * Long.parseLong(factor);

            matcher.appendReplacement(result, Matcher.quoteReplacement(twoDigits(value)));
        }

        matcher.appendTail(result);

        return result.toString();
    }

    // A frase da carta: itens unidos por " + " e o complemento livre no fim, como no modelo em Word
    public static String sentence(List<String> renderedItems, String complement) {

        String items = String.join(ITEM_SEPARATOR, renderedItems);

        if (complement == null || complement.isBlank()) {
            return items;
        }

        return items + " " + complement.trim();
    }

    // "05 dias", "03 reuniões": o modelo sempre usa dois dígitos
    private static String twoDigits(long value) {
        return String.format("%02d", value);
    }
}
