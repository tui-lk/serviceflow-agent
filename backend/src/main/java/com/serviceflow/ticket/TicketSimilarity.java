package com.serviceflow.ticket;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Small, deterministic lexical similarity helper (Chinese character bigrams + ASCII words).
 * It is intentionally dependency-free and explainable; no vectors or external model.
 */
final class TicketSimilarity {

	private static final Pattern ASCII_WORD = Pattern.compile("[a-z0-9]+");
	private static final Pattern HAN_RUN = Pattern.compile("\\p{IsHan}+");

	private TicketSimilarity() {
	}

	static double cosine(String left, String right) {
		Map<String, Integer> a = termCounts(left);
		Map<String, Integer> b = termCounts(right);
		if (a.isEmpty() || b.isEmpty()) {
			return 0.0;
		}
		double dot = 0.0;
		for (Map.Entry<String, Integer> entry : a.entrySet()) {
			Integer other = b.get(entry.getKey());
			if (other != null) {
				dot += entry.getValue() * other;
			}
		}
		if (dot == 0.0) {
			return 0.0;
		}
		double normA = 0.0;
		for (int value : a.values()) {
			normA += value * value;
		}
		double normB = 0.0;
		for (int value : b.values()) {
			normB += value * value;
		}
		return dot / (Math.sqrt(normA) * Math.sqrt(normB));
	}

	static Map<String, Integer> termCounts(String text) {
		Map<String, Integer> counts = new HashMap<>();
		if (text == null || text.isBlank()) {
			return counts;
		}
		String normalized = text.toLowerCase(Locale.ROOT);
		Matcher ascii = ASCII_WORD.matcher(normalized);
		while (ascii.find()) {
			counts.merge(ascii.group(), 1, Integer::sum);
		}
		Matcher han = HAN_RUN.matcher(normalized);
		while (han.find()) {
			String run = han.group();
			if (run.length() == 1) {
				counts.merge(run, 1, Integer::sum);
				continue;
			}
			for (int i = 0; i + 1 < run.length(); i++) {
				counts.merge(run.substring(i, i + 2), 1, Integer::sum);
			}
		}
		return counts;
	}

	static List<String> tokens(String text) {
		return new ArrayList<>(termCounts(text).keySet());
	}

}
