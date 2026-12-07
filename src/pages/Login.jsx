import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  ChakraProvider,
  Field,
  Heading,
  Input,
  Link as ChakraLink,
  Stack,
  Text,
} from '@chakra-ui/react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { authClient } from '@/api/authClient';
import { safeReturnTo } from '@/lib/authReturnTo';
import { chakraSystem } from '@/lib/chakraSystem';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      const result = await authClient.login(email, password);
      if (result?.user) {
        const target = safeReturnTo();
        window.location.assign(target || '/');
        return;
      }

      setError('Não foi possível concluir o login. Verifique suas credenciais.');
    } catch (err) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao fazer login.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ChakraProvider value={chakraSystem}>
      <Box as="main" className="login-page">
        <Box as="section" className="login-story" aria-label="VoucherRest">
          <Box className="login-story-overlay" aria-hidden="true" />
          <Box className="login-brand">
            <UtensilsCrossed aria-hidden="true" size={32} strokeWidth={2.2} />
            <Text as="span">VoucherRest</Text>
          </Box>

          <Box className="login-story-copy">
            <Text className="login-eyebrow">
              <span aria-hidden="true" />
              Controle sem atrito
            </Text>
            <Heading as="h2" className="login-story-title">
              O seu restaurante,
              <br />
              <span>mais leve.</span>
            </Heading>
            <Text className="login-story-description">
              Organize benefícios, cortesia e eventos em um só lugar.
            </Text>
          </Box>

          <Text className="login-credit">Idealizado por Ramon Hernandes</Text>
        </Box>

        <Box as="section" className="login-panel" aria-labelledby="login-title">
          <Box className="login-form-wrap">
            <Box className="login-mobile-brand" aria-hidden="true">
              <UtensilsCrossed size={26} strokeWidth={2.2} />
              <Text as="span">VoucherRest</Text>
            </Box>

            <Stack gap={{ base: '7', md: '14' }} className="login-content-stack">
              <Stack gap="4">
                <Text className="login-welcome">Bem-vindo de volta</Text>
                <Heading as="h1" id="login-title" className="login-title">
                  Acesse seu painel
                </Heading>
                <Text className="login-subtitle">Veja seus vouchers em um relance.</Text>
              </Stack>

              <Box as="form" onSubmit={handleSubmit}>
                <Stack gap="9" className="login-fields-stack">
                  <Field.Root required width="full">
                    <Stack gap="2" width="full">
                      <Field.Label htmlFor="email" className="login-label">
                        E-mail<Field.RequiredIndicator />
                      </Field.Label>
                      <Box className="login-input-wrap">
                        <Mail aria-hidden="true" className="login-input-icon" size={21} />
                        <Input
                          id="email"
                          type="email"
                          autoComplete="email"
                          placeholder="voce@empresa.com"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          className="login-input"
                        />
                      </Box>
                    </Stack>
                  </Field.Root>

                  <Field.Root required width="full">
                    <Stack gap="2" width="full">
                      <Stack direction="row" justify="space-between" align="center">
                        <Field.Label htmlFor="password" mb="0" className="login-label">
                          Senha<Field.RequiredIndicator />
                        </Field.Label>
                        <ChakraLink asChild className="login-forgot-link">
                          <RouterLink to="/forgot-password">Esqueceu a senha?</RouterLink>
                        </ChakraLink>
                      </Stack>
                      <Box className="login-input-wrap">
                        <LockKeyhole aria-hidden="true" className="login-input-icon" size={21} />
                        <Input
                          id="password"
                          type={isPasswordVisible ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          className="login-input login-password-input"
                        />
                        <Button
                          type="button"
                          variant="plain"
                          className="login-password-toggle"
                          aria-label={isPasswordVisible ? 'Ocultar senha' : 'Mostrar senha'}
                          aria-pressed={isPasswordVisible}
                          aria-controls="password"
                          onClick={() => setIsPasswordVisible((visible) => !visible)}
                        >
                          {isPasswordVisible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
                        </Button>
                      </Box>
                    </Stack>
                  </Field.Root>

                  {error ? (
                    <Alert.Root
                      status="error"
                      variant="subtle"
                      borderRadius="lg"
                      bg="rgba(127, 29, 29, 0.28)"
                      color="#fecaca"
                    >
                      <Alert.Indicator color="#fca5a5" />
                      <Alert.Content>
                        <Alert.Description>{error}</Alert.Description>
                      </Alert.Content>
                    </Alert.Root>
                  ) : null}

                  <Button type="submit" className="login-submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Entrando...' : 'Entrar'}
                    {!isSubmitting && <ArrowRight aria-hidden="true" size={22} />}
                  </Button>
                </Stack>
              </Box>

              <Stack direction="row" justify="center" align="center" gap="2" className="login-security">
                <ShieldCheck aria-hidden="true" size={18} />
                <Text>Uso administrativo · Acesso por convite</Text>
              </Stack>
            </Stack>
          </Box>
        </Box>
      </Box>
    </ChakraProvider>
  );
}
