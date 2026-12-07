/** @type {import('next').NextConfig} */
const nextConfig = {
  // Descoberta do login do conector do Claude.
  // Os endereços /.well-known/... apontam para rotas normais (assim não precisa da pasta escondida .well-known).
  async rewrites() {
    return [
      { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/meta/servidor" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/meta/servidor" },
      { source: "/.well-known/openid-configuration", destination: "/api/oauth/meta/servidor" },
      { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/meta/recurso" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/meta/recurso" },
    ];
  },
};

export default nextConfig;
