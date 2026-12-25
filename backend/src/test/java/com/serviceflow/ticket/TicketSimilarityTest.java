package com.serviceflow.ticket;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TicketSimilarityTest {

	@Test
	void similarAfterSalesDescriptionsScoreHigherThanUnrelatedTickets() {
		double similar = TicketSimilarity.cosine("空调清洗后漏水，要求售后返修", "空调清洗完成后出现漏水，需要返修");
		double unrelated = TicketSimilarity.cosine("空调清洗后漏水，要求售后返修", "日常保洁改约到周六上午");
		assertTrue(similar > unrelated);
		assertTrue(similar > 0.2);
	}

	@Test
	void handlesEmptyAndNullTextDeterministically() {
		assertEquals(0.0, TicketSimilarity.cosine(null, "something"));
		assertEquals(0.0, TicketSimilarity.cosine("", "something"));
		assertEquals(1.0, TicketSimilarity.cosine("空调漏水", "空调漏水"), 1e-9);
	}

	@Test
	void extractsChineseBigramsAndAsciiWords() {
		var counts = TicketSimilarity.termCounts("空调清洗，order 1001");
		assertTrue(counts.containsKey("空调"));
		assertTrue(counts.containsKey("清洗"));
		assertTrue(counts.containsKey("order"));
		assertTrue(counts.containsKey("1001"));
	}

}
