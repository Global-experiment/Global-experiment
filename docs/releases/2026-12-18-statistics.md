# Public statistics — December 2026

The website has a **Statistics** page: visits, page views and participation
in the Global Experiment, with privacy protections. Pull requests #29 to #34;
the decision record is ADR 026.

## On the website: the Statistics page

**Statistics** is on the home page, after Documentation. The page shows six
figures in three groups:
- **Website traffic:** Visits, Page views and Pages per visit.
- **Visitor context:** Top country.
- **Participation:** Issues submitted and Feedback submitted.

**Periods:** This week, This month (the default), Last 6 months, This year
and All time.

**Detail sheets:** pressing a figure opens a sheet that explains what it
counts and shows the current period, the one before and the best one. Top
country opens the list of visits by country, grouped by region (United
Nations regions), then by country.

**About statistics** (in the page's menu) says what the page shows and how
privacy is protected, and credits DB-IP for the IP geolocation.

## Where the figures come from

- **Visits, page views and countries** come from the project's own Matomo,
  and only from visitors who pressed Accept on the "Data collection" banner
  (since 14 December 2026). Nothing is sent to Matomo before Accept, and
  never from the admin.
- **Feedback and issues** are counted from the website's own records, from
  18 December 2026. Every submission counts, archived ones included, by the
  kind the visitor sent (feedback or issue), whatever the review decides
  later.
- **Small groups are hidden:** a figure that describes fewer than 10 visits
  (for example a country) shows "Not enough data to display", so no one can
  be identified. Totals are not affected.
- A period that ends before a figure's first day shows "No data".

## Not on the page yet

Expenses (until the Treasury holds real expenses), unique visitors,
languages, devices, channels, the world map, the location filter and a
custom date range come in a later release.

## Documentation for developers

ADR 026 "Public statistics" and the operations guide for statistics describe
the data path, the consent rule, the small-number rule and the first day of
each source.

## Known issue

Since the release, Visits and Page views show 0 and Pages per visit shows
"No data", although Matomo records the visits: the website misreads one of
Matomo's answers. Countries are not affected. The figures will be right as
soon as this is fixed; no data is lost.
