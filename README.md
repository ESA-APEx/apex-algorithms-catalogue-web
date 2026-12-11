# APEx Algorithm Catalogue

A portal website for discovering algorithms onboarded onto APEx.

## Development

Follow these steps to start developing the site:

1. Install Volta for Nodejs version manager. Follow the guidelines here https://docs.volta.sh/guide/getting-started.

2. Install the Nodejs with correct version using Volta:

```sh
$ volta install node@22.23.4
```

3. Clone the repository.

```sh
$ git clone git@github.com:ESA-APEx/apex-algorithms-catalogue-web.git
$ cd apex-algorithms-catalogue-web
```

4. Install dependencies.

```sh
$ npm install
```

5. Run the dev server.

```sh
$ npm run dev
```

6. Preview the homepage url `https://localhost:4321/algorithms-catalogue` on your browser.

## Catalogue categories

Both catalogue loaders normalize the optional `algorithm.properties.certification`
metadata defined in
[the source record schema](https://github.com/ESA-APEx/apex_algorithms/pull/638):

| Source `certification.category` | Loaded `certification.category` | Visitor-facing label |
| :--- | :--- | :--- |
| `validated` | `validated` | Validated |
| `r_and_d` | `r_and_d` | R&D |
| Missing category or certification metadata | `community_contributed` | Community Contributed |

Category assignments are reviewed during onboarding; the catalogue does not
infer validation from benchmark presence or results. Funding (`esa` or `other`)
remains separate in `properties.certification.funding`, defaults to `other` when
missing, and does not affect the category. Both fields are populated after loading;
no separate category field is added. No validation document or legacy
`validation.status` field is required.
See the [source registration guide](https://github.com/ESA-APEx/apex_algorithms/blob/main/docs/catalogue.md#certification-metadata-and-categories)
for the metadata and review workflow.

## UI Testing

This project uses [Playwright](https://playwright.dev/) for UI testing. The test scripts are stored in `tests` folder.

Before running the tests, install the Playwright first:

```sh
$ npx playwright install --with-deps
```

After the installation, the tests can be run using command below:

```sh
$ npm run test
```

## CI/CD

The [`Test & build`](https://github.com/ESA-APEx/apex-algorithms-catalogue-web/actions/workflows/build.yml) workflow will run every time a new commit is detected in the main branch. This workflow will run the UI testing, create a release tag, and build + push a docker image to a registry automatically. The image version is determined using semver version and conventional commits. Read more details about the versioning system here https://www.conventionalcommits.org/en/v1.0.0/.

To deploy the website, follow these steps:

- Go to this repo https://github.com/ESA-APEx/Terraform-Projects/.
- Change the image version here https://github.com/ESA-APEx/Terraform-Projects/blob/main/algorithms-catalogue-web/locals.tf. You can specify different versions for dev and prod envs.
- Push the changes to the main branch. The deployment workflow will be running automatically.

> - Prod url: https://algorithm-catalogue.apex.esa.int/
> - Dev url: https://algorithm-catalogue.dev.apex.esa.int/

### Web pull request previews

The web PR workflow publishes the prerendered catalogue pages to GitHub Pages.
Server-only routes and APIs are not available in these static previews. Preview
builds run without deployment secrets, and publishing is coordinated with the
existing algorithm catalogue previews.

Previews from forks require a maintainer with write access to review the code
and comment `/approve-preview <full-head-sha>` on the PR. Approval applies only
to that commit; pushing another commit requires another approval. GitHub may
also require Actions approval for a first-time contributor. The previews share
the `esa-apex.github.io` origin with other projects, so only approve content
that is safe to run on that origin. The PR comment reports the commit deployed,
pending approval, errors, or cleanup status. Closing the PR removes its preview.

The shared Pages site is restored from the last deployed workflow artifact
(retained for 90 days). If it has expired or is unavailable, the workflow fails
instead of replacing the existing site with an incomplete one; an operator must
restore the shared site before retrying.

### APEx User Forum discussions

Each service page shows its APEx User Forum discussion inline. The feature is behind the `serviceDiscussion` feature flag in `src/featureflag.config.ts`: it is enabled on staging and in local development, and disabled on production and preview. When it is off, the section is not shown and the discussion API routes return 404. A forum topic is only created when someone posts the first message about a service, so services nobody discusses don't leave empty topics on the forum.

- **Reading** uses the forum's public API through `/api/services/{id}/discussion.json`, cached for one minute. The topic is found through its `external_id`: the service ID prefixed with `catalogue-` (see `src/lib/discourse-external-id.mjs`).
- **Posting** uses Discourse [User API Keys](https://meta.discourse.org/t/user-api-keys-specification/48536). The first time visitors post, they are sent to the forum, sign in with their APEx account (the forum uses the same Keycloak realm), and allow the catalogue to post on their behalf. The resulting key only works for that user. It is stored in an encrypted, HTTP-only cookie (sealed with `AUTH_SECRET`) and can be revoked with "Disconnect" or from the user's forum preferences.
- **Topic creation**: Discourse only accepts `external_id` from a regular API key, so on the first message the catalogue bot (`DISCOURSE_API_USERNAME`) creates the topic in `DISCOURSE_CATEGORY_ID` with a short service description. The visitor's message is then posted as the first reply under their own name. The bot's opening post is not shown inline.

Runtime configuration (environment of the running server, not the build):

| Variable | Description |
| --- | --- |
| `FORUM_URL` | HTTPS base URL of the forum. Defaults to `https://forum.apex.esa.int`. |
| `DISCOURSE_API_KEY` | API key for the bot user, limited to that user, with the granular scope `topics: write`. Without it, visitors can read discussions, and starting a new one opens the forum's composer with the title and category prefilled. |
| `DISCOURSE_API_USERNAME` | Username of the bot user, e.g. `apex-catalogue`. |
| `DISCOURSE_CATEGORY_ID` | Category for new service topics. Also preselected when the forum's own composer is used as a fallback. |
| `AUTH_SECRET` | Already used by Auth.js. Also encrypts the forum key cookie. |

Forum settings (admin, once per forum):

- `allowed user api auth redirects`: add `https://<catalogue host>/api/forum/callback` for each catalogue environment.
- `allow user api key scopes`: must include `read`, `write`, and `session_info` (the default).
- The category must allow `trust_level_0` to reply, and the APEx team should watch it.

Moderating service topics: deleting a service's topic in Discourse only soft-deletes it, and the deleted topic keeps the service's `external_id`. Visitors then can't start a new discussion for that service from the catalogue; they get a message pointing them to the forum. To allow a new discussion, either recover the topic, or permanently delete it (admins, with the `can permanently delete` site setting enabled). To close a discussion without blocking the service, close or archive the topic instead of deleting it.
### Build-time configuration

Service detail pages are prerendered when the image is built. `JUPYTER_LITE_BASE_URL`, `PUBLIC_STAGING_BASE_URL`, and `PUBLIC_PRODUCTION_BASE_URL` must therefore be available at build time. The workflow supplies them to both native builds and tests, and forwards them as Docker build arguments. The Dockerfile provides defaults for local builds; override them with `docker build --build-arg NAME=value ...`.

Use the direct `/lab/index.html` URL for `JUPYTER_LITE_BASE_URL`. The JupyterLite root redirect drops the `fromURL` query parameter, preventing the selected notebook from opening.

Changing these values in a Kubernetes ConfigMap does not update generated HTML or browser bundles. Rebuild and deploy the image after changing them. The Docker build currently uses `BUILD_TARGET=production`; preview builds also require the appropriate `BUILD_TARGET` and optionally `PR_NUMBER` before running the build.

Authentication settings (`AUTH_*`, `KEYCLOAK_*`, `BASIC_AUTH_*`) and Parquet settings (`PARQUET_*`) remain server runtime configuration. Supply them through Kubernetes Secrets or ConfigMaps, not Docker build arguments. Never pass authentication secrets into the image build.

### Navigation sync

The navbar, hamburger menu and footer are fetched from https://apex.esa.int/ at runtime (cached in memory for one hour, see `src/lib/main-site-navigation.ts`). If the main website is unreachable, the bundled `NavBar.astro`, `HamburgerMenu.astro` and `Footer.astro` components are used as fallback. These can be refreshed with `npm run download-navbar-footer`.

## Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                                                                             |
| :------------------------ | :------------------------------------------------------------------------------------------------- |
| `npm install`             | Install dependencies                                                                               |
| `npm run dev`             | Start local dev server at `localhost:4321`                                                         |
| `npm run build`           | Build your production site to `./dist/`                                                            |
| `npm run preview`         | Preview your build locally, before deploying                                                       |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check`                                                   |
| `npm run astro -- --help` | Get help using the Astro CLI                                                                       |
| `npm run test`            | Run all tests                                                                                      |
| `npm run test-unit`       | Run unit tests using Vitest                                                                        |
| `npm run test-e2e`        | Run E2E tests using Playwright                                                                     |
| `npm run download-source` | Download contents from ESA-APEx/apex_algorithms repository, and store them in `./contents/` folder |
| `npm run download-navbar-footer` | Refresh the fallback navbar, hamburger menu and footer from https://apex.esa.int/ in `./src/components/` |

## API Documentation

### Endpoints

#### `GET /api/services/benchmarks.json`

##### Description

Retrieves the latest benchmark status for each scenario.

##### Response

- **200 OK**: Returns a JSON array of benchmark status per scenario.
- **500 Internal Server Error**: Error fetching benchmark data.

##### Example Response

```json
[
  {
    "scenario_id": "service_1",
    "status": "healthy",
    "last_test_datetime": "2024-11-24T16:47:28.000Z"
  }
]
```

##### Response Fields

- `scenario_id` (string): The unique identifier of the scenario.
- `status` (string): The status of the benchmark ('health', 'warning', 'critical', or 'no benchmark').
- `last_test_datetime` (string): The datetime of the most recent test run in ISO 8601 format.

#### `GET /api/services/{id}/benchmarks.json`

##### Description

Retrieves benchmark data for a specified service or scenario, limited to successful runs within the default time period.

##### Parameters

- `id` (path parameter): The unique identifier of the service or scenario.

##### Response

- **200 OK**: Returns a JSON object of benchmark data.
- **500 Internal Server Error**: Error fetching benchmark data.

##### Example Response

```json
{
  "service_id": "service_1",
  "data": [
    {
      "cpu": 107,
      "memory": 390564,
      "costs": 4,
      "duration": 195.48,
      "input_pixel": 2.95,
      "max_executor_memory": 1.54,
      "network_received": 7047668,
      "area_size": 100.5,
      "start_time": "2024-11-24T16:47:28.000Z",
      "scenario_id": "service_1"
    }
  ]
}
```

##### Response Fields

- `service_id` (string): The ID of the service for which data is retrieved.
- `data` (array): An array of benchmarking data objects, each containing:
  - `cpu` (number): CPU usage in seconds.
  - `costs` (number): Costs associated with the benchmark.
  - `memory` (number): Memory usage in MB-seconds.
  - `duration` (number): Duration of the test in seconds.
  - `start_time` (string): The start time of the test in ISO 8601 format.
  - `input_pixel` (number): Input pixel usage in mega-pixels.
  - `max_executor_memory` (number): Maximum executor memory used in GB.
  - `network_received` (number): Amount of data received over the network in bytes.
  - `area_size` (number): Area size in square kilometers.
  - `scenario_id` (string): The scenario ID for this benchmark entry.

### Admin API Endpoints

The admin API endpoints provide advanced querying capabilities with additional features like date filtering.

#### `GET /api/admin/services/benchmarks.json`

##### Description

Retrieves comprehensive benchmark statistics from all services with date filtering.

##### Query Parameters

- `start` (string, optional): Start date for filtering in YYYY-MM-DD format.
- `end` (string, optional): End date for filtering in YYYY-MM-DD format.

##### Response

- **200 OK**: Returns a JSON object with benchmark data.
- **400 Bad Request**: Invalid query parameters.
- **500 Internal Server Error**: Error fetching benchmark data.

##### Example Response

```json
[
  {
    "runs": 100,
    "scenario_id": "service_1",
    "success_count": 90,
    "failed_count": 10,
    "last_test_datetime": "2024-11-24T16:47:28.000Z",
    "last_test_phase": "run-job",
    "status": "healthy"
  }
]
```

##### Response Fields

- `runs` (number): The total number of test runs.
- `scenario_id` (string): The unique identifier of the scenario.
- `success_count` (number): The total count of successful runs.
- `failed_count` (number): The total count of failed runs.
- `last_test_datetime` (string): The datetime of the most recent test run in ISO 8601 format.
- `last_test_phase` (string): The phase of the most recent test run.
- `status` (string): The status of the most recent test run ('healthy', 'warning', 'critical', or 'no benchmark').

#### `GET /api/admin/services/{id}/benchmarks.json`

##### Description

Retrieves detailed benchmark data for a specific scenario with date filtering.

##### Path Parameters

- `id` (string): The unique identifier of the scenario.

##### Query Parameters

- `start` (string, optional): Start date for filtering in YYYY-MM-DD format.
- `end` (string, optional): End date for filtering in YYYY-MM-DD format.

##### Response

- **200 OK**: Returns a JSON array with detailed benchmark data.
- **400 Bad Request**: Invalid query parameters or scenario ID.
- **500 Internal Server Error**: Error fetching benchmark data.

##### Example Response

```json
[
  {
    "cpu": 107,
    "memory": 390564,
    "costs": 4,
    "duration": 195.48,
    "input_pixel": 2.95,
    "max_executor_memory": 1.54,
    "network_received": 7047668,
    "start_time": "2024-11-24T16:47:28.000Z",
    "test_phase_end": "run-job",
    "test_outcome": "passed",
    "status": "healthy"
  }
]
```

##### Response Fields

- `cpu` (number): CPU usage in seconds.
- `memory` (number): Memory usage in MB-seconds.
- `costs` (number): Costs associated with the benchmark.
- `duration` (number): Duration of the test in seconds.
- `input_pixel` (number): Input pixel usage in mega-pixels.
- `max_executor_memory` (number): Maximum executor memory used in GB.
- `network_received` (number): Amount of data received over the network in bytes.
- `start_time` (string): The start time of the test in ISO 8601 format.
- `test_phase_end` (string): The phase in which the test ended (e.g., 'create-job', 'run-job').
- `test_outcome` (string): The outcome of the test (e.g., 'passed', 'failed').
- `status` (string): Status of the benchmark ('health', 'warning', 'critical', or 'no benchmark').
