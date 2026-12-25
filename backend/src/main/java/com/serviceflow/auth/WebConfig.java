package com.serviceflow.auth;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

	private final AuthInterceptor authInterceptor;
	private final InternalAuthInterceptor internalAuthInterceptor;

	public WebConfig(AuthInterceptor authInterceptor, InternalAuthInterceptor internalAuthInterceptor) {
		this.authInterceptor = authInterceptor;
		this.internalAuthInterceptor = internalAuthInterceptor;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(this.authInterceptor)
				.addPathPatterns("/api/**")
				.excludePathPatterns("/api/probe/**", "/api/auth/login");
		registry.addInterceptor(this.internalAuthInterceptor)
				.addPathPatterns("/internal/**");
	}

}
