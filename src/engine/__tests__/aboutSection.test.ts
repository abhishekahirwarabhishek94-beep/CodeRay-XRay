import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AboutSection,
  DEVELOPER_PROFILE,
  PROJECT_INFO,
} from '../../components/AboutSection';

describe('Settings: About CodeRay XRay & Developer Section', () => {
  it('reads actual application version from package.json via Vite config and contains exact profile metadata', () => {
    expect(PROJECT_INFO.version).toBe(__APP_VERSION__);
    expect(PROJECT_INFO.version).toBe('1.0.0');
    expect(PROJECT_INFO.creationYear).toBe('2026');
    expect(DEVELOPER_PROFILE.name).toBe('Abhishek');
    expect(DEVELOPER_PROFILE.role).toBe('Founder & Developer');
    expect(DEVELOPER_PROFILE.college).toBe('SATI Vidisha');
    expect(DEVELOPER_PROFILE.course).toBe('B.Tech CSE Core');
  });

  it('renders all four structured sub-sections with safe external links, mailto, and no photo/portfolio', () => {
    const html = renderToStaticMarkup(React.createElement(AboutSection));

    expect(html).toContain('About CodeRay XRay');
    expect(html).toContain('About the Product');
    expect(html).toContain('Meet the Developer');
    expect(html).toContain('Connect');
    expect(html).toContain('Project Information');

    expect(html).toContain('An interactive code visualization and learning platform for students.');
    expect(html).toContain(`v${PROJECT_INFO.version}`);
    expect(html).toContain('Abhishek');
    expect(html).toContain('Founder &amp; Developer');
    expect(html).toContain('SATI Vidisha');
    expect(html).toContain('B.Tech CSE Core');
    expect(html).toContain('2026');
    expect(html).toContain('© 2026 Abhishek. All rights reserved.');

    expect(html).toContain('href="mailto:abhishekahirwarabhishek94@gmail.com"');
    expect(html).toContain(
      'href="https://github.com/abhishekahirwarabhishek94-beep" target="_blank" rel="noopener noreferrer"'
    );
    expect(html).toContain(
      'href="https://www.linkedin.com/in/abhishek-ahirwar-ai" target="_blank" rel="noopener noreferrer"'
    );

    expect(html).not.toContain('<img');
    expect(html.toLowerCase()).not.toContain('portfolio');
  });
});
