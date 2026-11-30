import { createSystem, defaultConfig } from '@chakra-ui/react';

const chakraConfig = { ...defaultConfig, globalCss: {}, preflight: false };

export const chakraSystem = createSystem(chakraConfig);
