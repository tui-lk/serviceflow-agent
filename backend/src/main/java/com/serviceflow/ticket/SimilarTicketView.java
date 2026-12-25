package com.serviceflow.ticket;

public record SimilarTicketView(
		long id,
		String type,
		String status,
		String priority,
		String summary,
		double score,
		String reason) {

}
