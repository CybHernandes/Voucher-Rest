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
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Ticket } from 'lucide-react';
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
      <Box as="main" className="mesh-wrapper">
        <Box className="mesh-background" aria-hidden="true" />
        <Box as="section" className="mesh-content" aria-labelledby="login-title">
          <Stack gap="8">
            <Stack gap="5" align="center" textAlign="center">
              <Box
                width="16"
                height="16"
                borderRadius="xl"
                border="1px solid rgba(255, 255, 255, 0.08)"
                bg="rgba(255, 255, 255, 0.06)"
                display="flex"
                alignItems="center"
                justifyContent="center"
                color="white"
              >
                <Ticket aria-hidden="true" size={28} strokeWidth={2.2} />
              </Box>
              <Stack gap="1">
                <Heading
                  as="h1"
                  id="login-title"
                  fontSize={{ base: '2xl', sm: '3xl' }}
                  fontWeight="bold"
                  letterSpacing="-0.04em"
                  color="white"
                >
                  VoucherRest
                </Heading>
                <Text color="#94a3b8" fontSize="sm">
                  Acesso restrito · Sistema interno de vouchers
                </Text>
              </Stack>
            </Stack>

            <Box as="form" onSubmit={handleSubmit}>
              <Stack gap="5">
                <Field.Root required width="full">
                  <Stack gap="2" width="full">
                    <Field.Label
                      htmlFor="email"
                      color="#d1d9e0"
                      fontSize="sm"
                      fontWeight="semibold"
                    >
                      E-mail<Field.RequiredIndicator />
                    </Field.Label>
                    <Box position="relative">
                      <Mail
                        aria-hidden="true"
                        size={20}
                        style={{
                          position: 'absolute',
                          left: '1rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: '#8795a5',
                          pointerEvents: 'none',
                        }}
                      />
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="seu@email.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        width="full"
                        height="14"
                        borderWidth="1px"
                        borderStyle="solid"
                        borderColor="#39495a"
                        borderRadius="lg"
                        bg="#263545"
                        pl="12"
                        pr="4"
                        color="white"
                        fontSize="md"
                        _placeholder={{ color: '#94a3b8' }}
                        _focusVisible={{
                          borderColor: '#76e3d3',
                          boxShadow: '0 0 0 1px #76e3d3',
                        }}
                      />
                    </Box>
                  </Stack>
                </Field.Root>

                <Field.Root required width="full">
                  <Stack gap="2" width="full">
                    <Stack direction="row" justify="space-between" align="center">
                      <Field.Label
                        htmlFor="password"
                        mb="0"
                        color="#d1d9e0"
                        fontSize="sm"
                        fontWeight="semibold"
                      >
                        Senha<Field.RequiredIndicator />
                      </Field.Label>
                      <ChakraLink
                        asChild
                        fontSize="xs"
                        fontWeight="semibold"
                        color="#42cdbb"
                        _hover={{ color: '#8aeee1', textDecoration: 'underline' }}
                      >
                        <RouterLink to="/forgot-password">Esqueceu a senha?</RouterLink>
                      </ChakraLink>
                    </Stack>
                    <Box position="relative" width="full">
                      <LockKeyhole
                        aria-hidden="true"
                        size={20}
                        style={{
                          position: 'absolute',
                          left: '1rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: '#8795a5',
                          pointerEvents: 'none',
                          zIndex: 1,
                        }}
                      />
                      <Input
                        id="password"
                        type={isPasswordVisible ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        size="lg"
                        width="full"
                        height="14"
                        borderWidth="1px"
                        borderStyle="solid"
                        borderColor="#39495a"
                        borderRadius="lg"
                        bg="#263545"
                        pl="12"
                        pr="12"
                        color="white"
                        fontSize="md"
                        _placeholder={{ color: '#94a3b8' }}
                        _focusVisible={{
                          borderColor: '#76e3d3',
                          boxShadow: '0 0 0 1px #76e3d3',
                        }}
                      />
                      <Button
                        type="button"
                        variant="plain"
                        position="absolute"
                        top="50%"
                        right="2"
                        transform="translateY(-50%)"
                        minW="auto"
                        height="auto"
                        p="2"
                        color="#8795a5"
                        _hover={{ color: 'white', bg: 'rgba(255, 255, 255, 0.08)' }}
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

                <Button
                  type="submit"
                  width="full"
                  size="lg"
                  height="14"
                  borderRadius="full"
                  bg="#76e3d3"
                  color="#10242a"
                  fontWeight="semibold"
                  fontSize="md"
                  transition="background-color 160ms ease, transform 160ms ease"
                  _hover={{ bg: '#8aeee1', transform: 'translateY(-1px)' }}
                  _active={{ bg: '#62d4c4', transform: 'translateY(0)' }}
                  _focusVisible={{ outline: '2px solid #a7f3e8', outlineOffset: '3px' }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Entrando...' : 'Entrar'}
                </Button>
              </Stack>
            </Box>

            <Stack direction="row" justify="center" align="center" gap="2">
              <ShieldCheck aria-hidden="true" size={16} color="#64748b" />
              <Text color="#64748b" fontSize="xs">
                Uso administrativo · Acesso por convite
              </Text>
            </Stack>
          </Stack>
        </Box>
      </Box>
    </ChakraProvider>
  );
}
