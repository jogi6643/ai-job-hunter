import { env } from '../config/env.js';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AI Job Hunter Agent API',
    version: '0.1.0',
    description: 'REST API for the AI Job Hunter Agent (Authentication, Profile, Resumes, Jobs, Applications, Notifications).',
  },
  servers: [{ url: `http://localhost:${env.API_PORT}`, description: 'Local Development Server' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        tags: ['System'],
        responses: { '200': { description: 'Service, PostgreSQL, and Redis status' } },
      },
    },
    '/api/auth/register': {
      post: {
        summary: 'Register a new user account',
        tags: ['Auth'],
        responses: {
          '201': { description: 'Account created and JWT returned' },
          '409': { description: 'Email already exists' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        summary: 'Authenticate and receive a JWT',
        tags: ['Auth'],
        responses: {
          '200': { description: 'Authenticated' },
          '401': { description: 'Invalid credentials' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        summary: 'Get current authenticated user',
        tags: ['Auth'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Current user' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/api/profile': {
      get: {
        summary: 'Get user profile and skills',
        tags: ['Profile'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Profile and skills' } },
      },
      put: {
        summary: 'Update user profile and skills',
        tags: ['Profile'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Updated profile and skills' } },
      },
    },
  },
};
