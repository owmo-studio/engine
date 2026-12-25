/** @jest-environment node */
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

test('npm packs only current bundle entry points, maps and declarations from dist', () => {
    const root = join(__dirname, '..');
    const dist = join(root, 'dist');
    mkdirSync(dist, {recursive: true});
    const fixture = mkdtempSync(join(dist, 'pack-check-'));
    try {
        copyFileSync(join(root, 'package.json'), join(fixture, 'package.json'));
        mkdirSync(join(fixture, 'dist', 'release-1.0.0'), {recursive: true});
        const outputs = ['index.d.mts', 'index.d.ts', 'index.js', 'index.js.map', 'index.mjs', 'index.mjs.map'];
        const archive = 'release-1.0.0/owmo-engine-1.0.0.tgz';
        for (const file of [...outputs, 'index.old.js', archive, archive + '.sha256']) {
            writeFileSync(join(fixture, 'dist', file), 'fixture');
        }

        const result = execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--offline', '--json', '--cache', join(fixture, 'cache')], {
            cwd: fixture,
            encoding: 'utf8',
        });
        const [pack] = JSON.parse(result);
        const files = pack.files.map(({path}: {path: string}) => path).filter((path: string) => path.startsWith('dist/'));
        expect(files.sort()).toEqual(outputs.map(name => 'dist/' + name));
    } finally {
        rmSync(fixture, {recursive: true, force: true});
    }
});
